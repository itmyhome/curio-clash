// 🔫 《奇珍突围 · Curio Rush》（向末日开炮 · 2.5D 倍增门算术射击跑酷）
// 核心亮点：纯 2.5D 透视博物馆长桥 + 左右拖拽实时走位 + 集火把红门(-5)打翻成蓝门(+12/×2) + 奇珍补给桶掉落神器 + 关底巨像 Boss 弹幕躲避 + 战后肉鸽三选一 + 3 枚金粉战术道具 + 断点续玩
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
const Y_TOP = 64; // 透视地平线 Y
const Y_PLAYER = 498; // 玩家小队基准 Y
const W_TOP = 152; // 远处桥面总宽
const W_BOT = 408; // 近处桥面总宽
const STAGE_LENGTH = 100; // 每关推进距离（0..100%，约 26 秒冲刺 + Boss 战）

// 主题展桥配色
const STAGE_THEMES = [
  { name_zh: "第 1 关 · 埃及神庙长桥", name_en: "Stage 1 · Temple Bridge", boss_zh: "黄金法老巨像", boss_en: "Golden Pharaoh", bg0: "#111a30", bg1: "#070b15", floor0: "#1a2744", floor1: "#0e1628", accent: "#f5c542" },
  { name_zh: "第 2 关 · 中世纪军械桥", name_en: "Stage 2 · Armory Bridge", boss_zh: "黑曜石重装骑士", boss_en: "Obsidian Knight", bg0: "#1f1528", bg1: "#0b0812", floor0: "#2b1c36", floor1: "#160e1f", accent: "#fb7185" },
  { name_zh: "第 3 关 · 帝国珍宝金桥", name_en: "Stage 3 · Imperial Bridge", boss_zh: "紫禁金龙镇馆像", boss_en: "Imperial Dragon", bg0: "#1b1732", bg1: "#090714", floor0: "#28204a", floor1: "#130f26", accent: "#c084fc" },
  { name_zh: "无尽末日裂隙", name_en: "Endless Doomsday Rift", boss_zh: "虚空末日巨像", boss_en: "Void Colossus", bg0: "#0d1f2d", bg1: "#050b12", floor0: "#122b3e", floor1: "#091722", accent: "#38bdf8" },
];

// 3 枚战术道具（开局各免费 1 次，局内修复金粉补货，单局限补 3 次）
const RUSH_PROPS = [
  {
    id: "airstrike",
    key: "Q",
    icon: "☄️",
    cost: 25,
    zh: "馆长空袭",
    en: "Airstrike",
    desc_zh: "呼叫流星光束清空桥上所有怪潮与路障（对 Boss 造成 30% 巨伤）",
    desc_en: "Wipes all oncoming enemies & deals 30% HP to Boss",
  },
  {
    id: "squad_boost",
    key: "E",
    icon: "🛡️",
    cost: 20,
    zh: "紧急增援",
    en: "Reinforce",
    desc_zh: "立即空降 +8 名奇珍卫士并附带 2.5 秒鎏金护盾！",
    desc_en: "Drops +8 Curio Guards + 2.5s golden shield",
  },
  {
    id: "overdrive",
    key: "R",
    icon: "⚡",
    cost: 30,
    zh: "狂暴连射",
    en: "Overdrive",
    desc_zh: "8 秒内 2.5× 极速连射 + 穿透金光弹，1 秒把红门打翻成蓝门！",
    desc_en: "8s of 2.5x fire rate + piercing golden lasers",
  },
];

// 击败关底 Boss 后的肉鸽三选一军备升级
const RUSH_UPGRADES = [
  { id: "fireRate", icon: "🔥", zh: "极速连射", en: "Rapid Fire", desc_zh: "全队基础射速 +25%，抢打红门更快！", desc_en: "+25% squad fire rate", color: "#fb923c" },
  { id: "spread", icon: "🔱", zh: "扇形散弹", en: "Tri-Spread", desc_zh: "每次射击追加宽幅弹幕，清怪效率翻倍！", desc_en: "+1 extra spread projectile per volley", color: "#38bdf8" },
  { id: "pierce", icon: "💎", zh: "穿透弹头", en: "Armor Pierce", desc_zh: "子弹可连续穿透多名敌人直击后排与 Boss！", desc_en: "Bullets pierce through enemies", color: "#c084fc" },
  { id: "explosive", icon: "💥", zh: "爆裂榴弹", en: "Blast Rounds", desc_zh: "命中怪潮触发小范围爆炸溅射伤害！", desc_en: "Shots deal AoE splash damage", color: "#f43f5e" },
  { id: "dmg", icon: "⚔️", zh: "穿甲增伤", en: "Heavy Rounds", desc_zh: "单发弹头基础伤害 +35%，瞬间融化 Boss！", desc_en: "+35% bullet damage", color: "#f5c542" },
  { id: "squad", icon: "🛡️", zh: "精英增援", en: "Elite Squad", desc_zh: "立即扩编 +7 名奇珍卫士加入突围阵型！", desc_en: "Immediately add +7 Curio Guards", color: "#4ade80" },
];

// 2.5D 透视投影：nx ∈ [-1, 1]（横向），z ∈ [0, 1.1]（0=地平线，1=玩家位置）
function project(nx, z) {
  const cz = Math.max(0, Math.min(1.18, z));
  const p = Math.pow(cz, 1.38);
  const y = Y_TOP + (Y_PLAYER - Y_TOP) * p;
  const bridgeW = W_TOP + (W_BOT - W_TOP) * p;
  const halfW = bridgeW / 2;
  const x = W / 2 + nx * halfW;
  const scale = bridgeW / W_BOT;
  return { x, y, scale, halfW, bridgeW };
}

function getTheme(stage) {
  return STAGE_THEMES[Math.min(STAGE_THEMES.length - 1, Math.max(0, stage - 1))];
}

function formatGateLabel(g) {
  if (g.kind === "rate") return `🔥 射速+${g.val}%`;
  if (g.kind === "dmg") return `⚔️ 攻击+${g.val}%`;
  if (g.kind === "mul") return `×${g.val}`;
  if (g.kind === "div") return `÷${g.val}`;
  return g.val >= 0 ? `+${g.val}` : `${g.val}`;
}

export async function mountRushGame(mount, ctx, arcadeState) {
  const zh = ctx.lang === "zh";
  const uid = ctx.profile?.id || "";

  mount.innerHTML = `<div class="panel">${zh ? "🔫 正在部署 2.5D 博物馆突围防线…" : "🔫 Deploying Curio Rush defense bridge…"}</div>`;

  const savedCp = loadArcadeCheckpoint(uid, "rush");
  const useTrial = Boolean(arcadeState?.consumeChallengeTrial);
  if (arcadeState) arcadeState.consumeChallengeTrial = false;
  const startRes = await apiPost("/api/v1/arcade", { action: "start", game: "rush", challenge_trial: useTrial });
  if (!startRes.ok) {
    mount.innerHTML = `<div class="panel">${esc(startRes.data.error || "Failed to start Curio Rush")}</div>`;
    return;
  }

  let runToken = startRes.data.run_token;
  let artifacts = Array.isArray(startRes.data.artifacts) ? startRes.data.artifacts : [];
  let propPrices = startRes.data.prop_prices || { airstrike: 25, squad_boost: 20, overdrive: 30 };
  let propBuyCap = Number(startRes.data.prop_buy_cap) || 3;
  let propBuysUsed = 0;
  let stats = startRes.data.stats || {};

  // 预加载大都会真实文物图（供补给桶与 Boss 巨像使用）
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

  const st = {
    phase: "ready", // "ready" | "running" | "boss" | "upgrade" | "gameover"
    stage: 1,
    stagesCleared: 0,
    dist: 0, // 0..100
    score: 0,
    squad: 4, // 当前小队人数
    maxSquadReached: 4,
    squadNx: 0, // 横向位置 [-0.84, 0.84]
    targetNx: 0,
    fireRateMult: 1.0,
    dmgMult: 1.0,
    spreadLv: 0,
    pierceLv: 0,
    explosiveLv: 0,
    overdriveTimer: 0,
    shieldTimer: 0,
    hurtFlash: 0,
    scrollOffset: 0,
    fireCooldown: 0,
    spawnTimer: 0.4,
    waveCursor: 0,
    kills: 0,
    gatesFlipped: 0,
    props: { airstrike: 1, squad_boost: 1, overdrive: 1 },
    // 动态实体
    gates: [], // { pairId, lane: -1|1, nx, z, kind: 'add'|'mul'|'div'|'rate'|'dmg', val, hitsToInc, hitAcc, flash, triggered }
    barrels: [], // { id, nx, z, hp, maxHp, rewardKind, rewardLabel, artIdx, flash }
    enemies: [], // { id, nx, z, hp, maxHp, speed, size, flash, kind }
    hazards: [], // { id, nx, z, widthNx, dir, speed }
    bullets: [], // { nx, z, vnx, vz, dmg, pierceLeft, explosive, color }
    boss: null, // { nx, z, hp, maxHp, artIdx, atkTimer, telegraphLane, telegraphTimer, projectiles: [] }
    particles: [],
    floats: [],
    shake: 0,
    nextId: 1,
    finished: false,
    settling: false,
    startedAt: Date.now(),
  };

  let rafId = 0;
  let lastTs = 0;
  let disposed = false;
  let propBuying = false;
  let upgradeLockUntil = 0;
  const keys = { left: false, right: false };
  let isDragging = false;

  const emitLiveScore = (highlightTag = "") => {
    const heroArt = artifacts.find((a) => a.tier === "UR" || a.iconic) || artifacts[0] || null;
    window.dispatchEvent(
      new CustomEvent("cc-arcade-score", {
        detail: {
          game: "rush",
          value: st.score,
          subLine: zh
            ? `第 ${st.stage} 关 · 最高 ${st.maxSquadReached} 人方阵 · 击倒 ${st.kills} 敌 · 翻蓝 ${st.gatesFlipped} 门`
            : `Stage ${st.stage} · Peak ${st.maxSquadReached} Squad · ${st.kills} Kills`,
          highlightTag:
            highlightTag ||
            (st.stagesCleared >= 3
              ? zh
                ? "👑 连破 3 关巨像 Boss · 末日突围大师！"
                : "👑 3-BOSS DOOMSDAY MASTER!"
              : st.stagesCleared >= 1
                ? zh
                  ? `🔫 已击碎 ${st.stagesCleared} 座关底巨像！`
                  : `🔫 ${st.stagesCleared} Bosses Cleared!`
                : ""),
          artifact: heroArt,
        },
      })
    );
  };

  const persistCheckpoint = () => {
    if (st.finished || st.phase === "gameover") return;
    if (st.stagesCleared === 0 && st.score === 0) return;
    // 在关卡节点持久化进度，切走再回来可从当前关直接续玩！
    saveArcadeCheckpoint(uid, "rush", {
      stage: st.stage,
      stagesCleared: st.stagesCleared,
      score: st.score,
      squad: Math.max(4, st.squad),
      maxSquadReached: st.maxSquadReached,
      fireRateMult: st.fireRateMult,
      dmgMult: st.dmgMult,
      spreadLv: st.spreadLv,
      pierceLv: st.pierceLv,
      explosiveLv: st.explosiveLv,
      kills: st.kills,
      gatesFlipped: st.gatesFlipped,
      props: { ...st.props },
    });
  };

  // 生成一对红/蓝算术倍增门（让每组门都有鲜明的“抢打翻蓝”策略博弈！）
  const spawnGatePair = (zPos = 0.04) => {
    const pairId = st.nextId++;
    const flipSide = Math.random() < 0.5 ? 1 : -1;
    const roll = Math.random();
    const s = st.stage;

    let gA;
    let gB;
    const redHits = s >= 3 ? 3 : 2;
    const blueHits = s >= 3 ? 4 : 3;
    if (roll < 0.44) {
      // 经典红门翻蓝博弈：固定清晰命中阈值，射速越高翻蓝越快，与视觉子弹 1:1 严格同步！
      const negVal = -(3 + Math.floor(Math.random() * (3 + s)));
      const safeVal = 2 + Math.floor(Math.random() * 3);
      gA = { kind: "add", val: negVal, hitsToInc: redHits };
      gB = { kind: "add", val: safeVal, hitsToInc: blueHits };
    } else if (roll < 0.72) {
      // 倍增 vs 火力门：一边 ×2（或可射增援门），另一边 射速/攻击 buff
      const isBuffRate = Math.random() < 0.55;
      gA =
        st.squad <= 38
          ? { kind: "mul", val: 2, hitsToInc: 999 }
          : { kind: "add", val: 8 + s * 2, hitsToInc: blueHits };
      gB = isBuffRate
        ? { kind: "rate", val: 18 + s * 4, hitsToInc: 999 }
        : { kind: "dmg", val: 20 + s * 5, hitsToInc: 999 };
    } else {
      // 双红危急门：一边 ÷2（不可增），另一边 -4~-8（集火迅速打翻成蓝门！）
      const negVal = -(4 + Math.floor(Math.random() * (4 + s)));
      gA = { kind: "div", val: 2, hitsToInc: 999 };
      gB = { kind: "add", val: negVal, hitsToInc: redHits };
    }

    const leftGate = flipSide === 1 ? gA : gB;
    const rightGate = flipSide === 1 ? gB : gA;

    for (const [lane, cfg] of [
      [-1, leftGate],
      [1, rightGate],
    ]) {
      st.gates.push({
        id: st.nextId++,
        pairId,
        lane,
        nx: lane * 0.5,
        z: zPos,
        kind: cfg.kind,
        val: cfg.val,
        startedRed: cfg.kind === "div" || (cfg.kind === "add" && cfg.val < 0),
        hitsToInc: cfg.hitsToInc,
        hitAcc: 0,
        flash: 0,
        triggered: false,
      });
    }
  };

  // 生成奇珍补给桶（打爆掉落散弹/穿透/爆裂/火力神器）
  const spawnRelicBarrel = (zPos = 0.04) => {
    const nx = (Math.random() < 0.5 ? -0.52 : 0.52) + (Math.random() - 0.5) * 0.16;
    const rewards = [
      { kind: "spread", label: zh ? "🔱 散弹+" : "🔱 Spread+" },
      { kind: "pierce", label: zh ? "💎 穿透+" : "💎 Pierce+" },
      { kind: "explosive", label: zh ? "💥 爆裂+" : "💥 Blast+" },
      { kind: "rate", label: zh ? "🔥 射速+20%" : "🔥 Rate+20%" },
      { kind: "squad", label: zh ? "👥 +5 队员" : "👥 +5 Squad" },
    ];
    const rw = rewards[Math.floor(Math.random() * rewards.length)];
    const hp = Math.max(8, Math.round((8 + st.stage * 8) * (1 + st.squad * 0.08)));
    st.barrels.push({
      id: st.nextId++,
      nx,
      z: zPos,
      hp,
      maxHp: hp,
      rewardKind: rw.kind,
      rewardLabel: rw.label,
      artIdx: artifacts.length ? Math.floor(Math.random() * artifacts.length) : 0,
      flash: 0,
    });
  };

  // 生成诅咒文物兵潮（成群冲锋，可被穿透/爆裂弹幕收割！）
  const spawnEnemySquad = (zPos = 0.04) => {
    const laneCenter = [-0.55, 0, 0.55][Math.floor(Math.random() * 3)];
    const count = Math.min(11, 4 + st.stage * 2 + Math.floor(Math.random() * 3));
    const unitHp = Math.max(2, Math.round(2.5 + st.stage * 2.4 + (st.dist / 100) * st.stage * 2.2));
    for (let i = 0; i < count; i++) {
      const col = (i % 3) - 1;
      const row = Math.floor(i / 3);
      const nx = Math.max(-0.82, Math.min(0.82, laneCenter + col * 0.16 + (Math.random() - 0.5) * 0.05));
      st.enemies.push({
        id: st.nextId++,
        nx,
        z: Math.max(0.01, zPos - row * 0.032),
        hp: unitHp,
        maxHp: unitHp,
        speed: 0.21 + st.stage * 0.014,
        flash: 0,
        kind: i === 0 && st.stage >= 2 ? "elite" : "grunt",
      });
    }
  };

  // 第 2 关起加入左右巡逻的红色锯刃路障，强迫走位躲避
  const spawnHazard = (zPos = 0.04) => {
    st.hazards.push({
      id: st.nextId++,
      nx: Math.random() < 0.5 ? -0.45 : 0.45,
      z: zPos,
      widthNx: 0.42,
      dir: Math.random() < 0.5 ? 1 : -1,
      speed: 0.55 + st.stage * 0.08,
    });
  };

  // 召唤当前关卡关底巨像 Boss！
  const spawnStageBoss = () => {
    st.phase = "boss";
    st.gates = [];
    st.hazards = [];
    const urIdx = Math.max(0, artifacts.findIndex((a) => a.tier === "UR" || a.iconic));
    const bossHp = Math.round((85 + st.stage * 95) * (1 + Math.min(3.5, st.squad * 0.07)));
    st.boss = {
      nx: 0,
      z: 0.24,
      hp: bossHp,
      maxHp: bossHp,
      artIdx: urIdx,
      atkTimer: 2.2,
      telegraphLane: null, // -1 | 0 | 1
      telegraphTimer: 0,
      flash: 0,
      projectiles: [], // { nx, z, speed }
    };
    st.shake = 12;
    playBigScore();
    addFloat(W / 2, 180, zh ? `👑 关底 Boss 降临！全力集火！` : `👑 STAGE ${st.stage} BOSS!`, "#fde047", 19);
    updateHud();
  };

  const spawnParticles = (x, y, color, count = 8, speed = 150) => {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.85);
      st.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: 2 + Math.random() * 2.6,
        color,
        life: 0.28 + Math.random() * 0.24,
        maxLife: 0.5,
      });
    }
  };

  const addFloat = (x, y, text, color = "#fde047", size = 14) => {
    if (st.floats.length > 28) st.floats.shift();
    st.floats.push({ x, y, text, color, size, life: 0.8, maxLife: 0.8 });
  };

  const prepareStageBoard = (stageNum, keepStats = false) => {
    st.stage = stageNum;
    st.dist = 0;
    st.gates = [];
    st.barrels = [];
    st.enemies = [];
    st.hazards = [];
    st.bullets = [];
    st.boss = null;
    st.spawnTimer = 1.3;
    st.waveCursor = 0;
    st.overdriveTimer = 0;
    st.shieldTimer = keepStats ? 1.5 : 0;

    if (!keepStats) {
      st.stagesCleared = 0;
      st.score = 0;
      st.squad = 4;
      st.maxSquadReached = 4;
      st.squadNx = 0;
      st.targetNx = 0;
      st.fireRateMult = 1.0;
      st.dmgMult = 1.0;
      st.spreadLv = 0;
      st.pierceLv = 0;
      st.explosiveLv = 0;
      st.kills = 0;
      st.gatesFlipped = 0;
      st.props = { airstrike: 1, squad_boost: 1, overdrive: 1 };
      st.finished = false;
      st.settling = false;
      st.startedAt = Date.now();
    }

    // 预摆第一组标志性红/蓝倍增门在桥上，进画面一眼就懂玩法！
    const firstPair = st.nextId++;
    st.gates.push(
      { id: st.nextId++, pairId: firstPair, lane: -1, nx: -0.5, z: 0.36, kind: "add", val: -4, startedRed: true, hitsToInc: 2, hitAcc: 0, flash: 0, triggered: false },
      { id: st.nextId++, pairId: firstPair, lane: 1, nx: 0.5, z: 0.36, kind: "add", val: 3, startedRed: false, hitsToInc: 3, hitAcc: 0, flash: 0, triggered: false }
    );
    st.phase = keepStats ? "running" : "ready";
  };

  let restoredFromCp = false;
  if (savedCp && Number(savedCp.stage) >= 1) {
    prepareStageBoard(Math.max(1, Number(savedCp.stage) || 1), true);
    st.stagesCleared = Math.max(0, Number(savedCp.stagesCleared) || 0);
    st.score = Math.max(0, Number(savedCp.score) || 0);
    st.squad = Math.max(4, Number(savedCp.squad) || 4);
    st.maxSquadReached = Math.max(st.squad, Number(savedCp.maxSquadReached) || st.squad);
    st.fireRateMult = Math.max(1, Number(savedCp.fireRateMult) || 1);
    st.dmgMult = Math.max(1, Number(savedCp.dmgMult) || 1);
    st.spreadLv = Math.max(0, Number(savedCp.spreadLv) || 0);
    st.pierceLv = Math.max(0, Number(savedCp.pierceLv) || 0);
    st.explosiveLv = Math.max(0, Number(savedCp.explosiveLv) || 0);
    st.kills = Math.max(0, Number(savedCp.kills) || 0);
    st.gatesFlipped = Math.max(0, Number(savedCp.gatesFlipped) || 0);
    st.props = {
      airstrike: Number(savedCp.props?.airstrike ?? 1),
      squad_boost: Number(savedCp.props?.squad_boost ?? 1),
      overdrive: Number(savedCp.props?.overdrive ?? 1),
    };
    st.phase = "ready";
    restoredFromCp = true;
  } else {
    prepareStageBoard(1, false);
  }

  // 构建主舞台 DOM（沿用游乐场双栏统一布局）
  mount.innerHTML = `
    <div class="arc-game-layout rush-layout">
      <div>
        <div class="arc-hud-row" style="grid-template-columns:repeat(4,minmax(0,1fr))">
          <div class="stat-pill"><span class="k">${zh ? "当前关卡" : "STAGE"}</span><strong id="rshStage" style="color:#fb7185">${st.stage}</strong></div>
          <div class="stat-pill"><span class="k">${zh ? "小队人数" : "SQUAD"}</span><strong id="rshSquad" style="color:#4ade80">👥 ${st.squad}</strong></div>
          <div class="stat-pill"><span class="k">${zh ? "战局得分" : "SCORE"}</span><strong id="rshScore" style="color:var(--gold)">${st.score.toLocaleString()}</strong></div>
          <div class="stat-pill"><span class="k">${zh ? "历史最高" : "BEST"}</span><strong id="rshBest" style="color:#c084fc">${(stats.best_rush || 0).toLocaleString()}</strong></div>
        </div>

        <div class="suika-canvas-wrap" style="border-color:rgba(251,113,133,.5)">
          <canvas id="rushCanvas" width="${W}" height="${H}"></canvas>

          <div id="rshStartBanner" style="position:absolute;inset:0;display:flex;align-items:flex-end;justify-content:center;padding-bottom:28px;pointer-events:none;z-index:6">
            <button type="button" class="btn" id="btnRshStart" style="pointer-events:auto;padding:11px 24px;font-size:15px;box-shadow:0 10px 28px rgba(245,197,66,.4)">
              🔫 ${restoredFromCp ? (zh ? `继续第 ${st.stage} 关突围！` : `Resume Stage ${st.stage}!`) : (zh ? "拖动 / 点击开始突围！" : "Drag or Click to Start!")}
            </button>
          </div>

          <div id="rshOverlay" style="display:none;position:absolute;inset:0;background:rgba(6,10,20,.88);backdrop-filter:blur(6px);z-index:12;align-items:center;justify-content:center;padding:16px"></div>
        </div>

        <!-- 3 枚战术道具快捷栏（Q / E / R + 修复金粉补货） -->
        <div class="arc-prop-bar" id="rshPropBar" style="margin-top:8px"></div>
      </div>

      <div class="panel" style="padding:14px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <strong style="font-size:15px;color:#fda4af">🔫 ${zh ? "奇珍突围 · 战况情报" : "Curio Rush · Tactical Intel"}</strong>
          <button type="button" class="chip-btn" id="btnRshRestart" style="font-size:11px">🔄 ${zh ? "重开第 1 关" : "Restart"}</button>
        </div>

        <div id="rshProgressBox" style="background:#0c1324;border:1px solid #243352;border-radius:10px;padding:9px 11px;margin-bottom:10px;font-size:12px"></div>

        <div style="margin-bottom:10px">
          <div style="font-size:11.5px;font-weight:800;color:var(--gold);margin-bottom:6px">⚔️ ${zh ? "当前火力武装（打爆补给桶 / 击破 Boss 升级）" : "Active Armaments"}</div>
          <div id="rshArmSlots" class="surv-weapon-slots"></div>
        </div>

        <div style="background:#0c1324;border:1px solid #1e2d4a;border-radius:10px;padding:10px 11px;margin-bottom:10px;font-size:12px;line-height:1.6;color:#cbd5e1">
          <div style="font-weight:800;color:#fde047;margin-bottom:4px">🎯 ${zh ? "向末日开炮 · 高手诀窍" : "Pro Tips"}</div>
          <div>• ${zh ? "<b>按住鼠标/手指左右滑</b>（或键盘 A/D、←/→），小队全程自动向前倾泻火力！" : "<b>Drag left/right</b> (or A/D) to steer your firing squad!"}</div>
          <div>• ${zh ? "<b>抢打红门翻蓝</b>：红门 <code>-4</code> 被火力持续命中会一路翻成蓝门 <code>+8</code>，收益暴涨！" : "<b>Flip Red Gates Blue</b>: Shoot red <code>-4</code> gates to flip them into <code>+8</code>!"}</div>
          <div>• ${zh ? "<b>集火补给桶</b>：打爆滚来的大都会文物桶，立刻解锁 🔱 散弹 / 💎 穿透 / 💥 爆裂！" : "<b>Pop Relic Barrels</b> for Spread, Pierce & Blast upgrades!"}</div>
          <div>• ${zh ? "<b>躲避 Boss 红区</b>：关底巨像发射红道冲击波时迅速横移躲避，同时疯狂输出！" : "<b>Dodge Boss Red Lanes</b> while pouring fire into the Boss!"}</div>
        </div>

        <div id="rshRewardTracker" style="background:rgba(245,197,66,.08);border:1px solid rgba(245,197,66,.3);border-radius:10px;padding:9px 11px;font-size:11.5px;color:#fde68a;line-height:1.6"></div>
      </div>
    </div>
  `;

  const canvas = mount.querySelector("#rushCanvas");
  const c = canvas.getContext("2d");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  c.scale(dpr, dpr);

  const elStage = mount.querySelector("#rshStage");
  const elSquad = mount.querySelector("#rshSquad");
  const elScore = mount.querySelector("#rshScore");
  const elBest = mount.querySelector("#rshBest");
  const elStartBanner = mount.querySelector("#rshStartBanner");
  const btnStart = mount.querySelector("#btnRshStart");
  const elOverlay = mount.querySelector("#rshOverlay");
  const elPropBar = mount.querySelector("#rshPropBar");
  const elProgressBox = mount.querySelector("#rshProgressBox");
  const elArmSlots = mount.querySelector("#rshArmSlots");
  const elRewardTracker = mount.querySelector("#rshRewardTracker");

  const updateHud = () => {
    if (elStage) elStage.textContent = String(st.stage);
    if (elSquad) elSquad.textContent = `👥 ${st.squad}`;
    if (elScore) elScore.textContent = st.score.toLocaleString();
    if (elBest) elBest.textContent = Math.max(Number(stats.best_rush) || 0, st.score).toLocaleString();
    if (elStartBanner) elStartBanner.style.display = st.phase === "ready" ? "flex" : "none";

    if (elProgressBox) {
      const th = getTheme(st.stage);
      const badges = [];
      if (st.overdriveTimer > 0) badges.push(`<span class="badge" style="background:rgba(245,197,66,.22);color:#fde047">⚡ ${zh ? `狂暴连射 ${st.overdriveTimer.toFixed(1)}s` : `Overdrive ${st.overdriveTimer.toFixed(1)}s`}</span>`);
      if (st.shieldTimer > 0) badges.push(`<span class="badge" style="background:rgba(74,222,128,.22);color:#86efac">🛡️ ${zh ? `鎏金护盾 ${st.shieldTimer.toFixed(1)}s` : `Shield ${st.shieldTimer.toFixed(1)}s`}</span>`);

      if (st.phase === "boss" && st.boss) {
        const pct = Math.max(0, Math.min(100, Math.round((st.boss.hp / st.boss.maxHp) * 100)));
        elProgressBox.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">
            <strong style="color:#fda4af">👑 ${zh ? th.boss_zh : th.boss_en}</strong>
            <strong style="color:#fde047">${Math.max(0, Math.ceil(st.boss.hp))} / ${st.boss.maxHp}</strong>
          </div>
          <div class="progress-bar" style="height:7px;margin:0"><div class="progress-fill" style="width:${pct}%;background:linear-gradient(90deg,#f43f5e,#f5c542)"></div></div>
          ${badges.length ? `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px">${badges.join("")}</div>` : ""}
        `;
      } else {
        const pct = Math.max(0, Math.min(100, Math.round((st.dist / STAGE_LENGTH) * 100)));
        elProgressBox.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">
            <strong style="color:#e2e8f0">${zh ? th.name_zh : th.name_en}</strong>
            <span style="color:#fde047;font-weight:800">${pct}% → 👑 Boss</span>
          </div>
          <div class="progress-bar" style="height:6px;margin:0"><div class="progress-fill" style="width:${pct}%;background:linear-gradient(90deg,#38bdf8,#f5c542)"></div></div>
          ${badges.length ? `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px">${badges.join("")}</div>` : ""}
        `;
      }
    }

    if (elArmSlots) {
      const pills = [
        `<span class="surv-w-pill">🔥 ${zh ? "射速" : "Rate"} <strong>${Math.round(st.fireRateMult * 100)}%</strong></span>`,
        `<span class="surv-w-pill">⚔️ ${zh ? "攻击" : "DMG"} <strong>${Math.round(st.dmgMult * 100)}%</strong></span>`,
      ];
      if (st.spreadLv > 0) pills.push(`<span class="surv-w-pill" style="border-color:#38bdf888">🔱 ${zh ? "散弹" : "Spread"} <strong>Lv.${st.spreadLv}</strong></span>`);
      if (st.pierceLv > 0) pills.push(`<span class="surv-w-pill" style="border-color:#c084fc88">💎 ${zh ? "穿透" : "Pierce"} <strong>Lv.${st.pierceLv}</strong></span>`);
      if (st.explosiveLv > 0) pills.push(`<span class="surv-w-pill" style="border-color:#fb718588">💥 ${zh ? "爆裂" : "Blast"} <strong>Lv.${st.explosiveLv}</strong></span>`);
      elArmSlots.innerHTML = pills.join("");
    }

    if (elRewardTracker) {
      const dailyDone = stats.daily_crate_claimed || st.stagesCleared >= 1 || st.score >= 3500;
      const weeklyDone = stats.weekly_mah_claimed || st.stagesCleared >= 3;
      elRewardTracker.innerHTML = `
        <div>📦 ${zh ? "每日免费木箱（击破第 1 关 Boss 或 3,500 分）" : "Daily Bonus Crate (Clear Stage 1 or 3,500 pts)"}：<strong>${dailyDone ? (zh ? "✅ 已达标" : "✅ Ready") : `${st.stagesCleared}/1`}</strong></div>
        <div>👑 ${zh ? "每周大师红木箱（连破 3 关巨像 Boss）" : "Weekly Mahogany Crate (Clear Stage 3 Boss)"}：<strong>${weeklyDone ? (zh ? "✅ 已达标" : "✅ Ready") : `${st.stagesCleared}/3`}</strong></div>
        <div>✨ ${zh ? `今日街机金粉池：${stats.daily_dust || 0}/150 · 局内道具补货：${propBuysUsed}/${propBuyCap}` : `Daily Arcade Dust: ${stats.daily_dust || 0}/150 · Refills: ${propBuysUsed}/${propBuyCap}`}</div>
      `;
    }
  };

  const renderPropBar = () => {
    if (!elPropBar) return;
    const dust = Number(ctx.profile?.dust) || 0;
    const buysLeft = Math.max(0, propBuyCap - propBuysUsed);
    elPropBar.innerHTML = RUSH_PROPS.map((p) => {
      const cnt = Math.max(0, Number(st.props[p.id]) || 0);
      const cost = Number(propPrices[p.id]) || p.cost;
      const canBuy = cnt === 0 && buysLeft > 0 && dust >= cost;
      const activeGlow =
        (p.id === "overdrive" && st.overdriveTimer > 0) ||
        (p.id === "squad_boost" && st.shieldTimer > 0);
      return `
        <button type="button" class="arc-prop-btn ${activeGlow ? "active" : ""}" data-rsh-prop="${p.id}" title="${esc(zh ? p.desc_zh : p.desc_en)}">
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

    elPropBar.querySelectorAll("[data-rsh-prop]").forEach((btn) => {
      btn.onclick = () => triggerProp(btn.dataset.rshProp);
    });
  };

  const startSprintIfReady = () => {
    if (st.phase !== "ready") return;
    st.phase = "running";
    playPegLaunch();
    updateHud();
  };

  // 触发 3 枚战术道具（含修复金粉服务端原子补货）
  const triggerProp = async (propId) => {
    if (st.finished || st.phase === "gameover" || st.phase === "upgrade" || propBuying) return;
    if (st.phase === "ready") startSprintIfReady();

    const cnt = Math.max(0, Number(st.props[propId]) || 0);
    if (cnt <= 0) {
      if (propBuysUsed >= propBuyCap) {
        ctx.toast(zh ? `本局道具补货已达上限（${propBuyCap}/${propBuyCap}）` : "Per-run refill limit reached");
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
        game: "rush",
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

    if (propId === "airstrike") {
      st.shake = 16;
      playKO();
      const killed = st.enemies.length;
      for (const e of st.enemies) {
        const pt = project(e.nx, e.z);
        spawnParticles(pt.x, pt.y, "#fb923c", 6, 170);
      }
      st.kills += killed;
      st.score += killed * 45 + st.hazards.length * 100;
      st.enemies = [];
      st.hazards = [];
      if (st.boss) {
        const bDmg = Math.ceil(st.boss.maxHp * 0.3);
        st.boss.hp -= bDmg;
        st.boss.flash = 0.25;
        const bp = project(st.boss.nx, st.boss.z);
        spawnParticles(bp.x, bp.y, "#fde047", 28, 240);
        addFloat(bp.x, bp.y - 24, `☄️ -${bDmg} BOSS!`, "#fb923c", 18);
      } else {
        addFloat(W / 2, 240, zh ? "☄️ 馆长空袭清屏！" : "☄️ AIRSTRIKE CLEAR!", "#fb923c", 19);
      }
    } else if (propId === "squad_boost") {
      st.squad = Math.min(180, st.squad + 8);
      st.maxSquadReached = Math.max(st.maxSquadReached, st.squad);
      st.shieldTimer = Math.max(st.shieldTimer, 2.6);
      playFreeBall();
      const pp = project(st.squadNx, 1);
      spawnParticles(pp.x, pp.y, "#4ade80", 16, 160);
      addFloat(pp.x, pp.y - 36, zh ? "🛡️ +8 奇珍卫士 + 护盾！" : "🛡️ +8 SQUAD + SHIELD!", "#4ade80", 16);
    } else if (propId === "overdrive") {
      st.overdriveTimer = Math.max(st.overdriveTimer, 8.0);
      playFeverFanfare();
      const pp = project(st.squadNx, 1);
      addFloat(pp.x, pp.y - 36, zh ? "⚡ 狂暴连射 8s（2.5×穿透）！" : "⚡ OVERDRIVE 8s!", "#fde047", 17);
    }

    updateHud();
    renderPropBar();
    emitLiveScore();
  };

  // 击破关底 Boss 后触发 3 选 1 肉鸽军备升级
  const openStageClearUpgrade = () => {
    st.stagesCleared += 1;
    const bossBonus = 2200 + st.stage * 800;
    st.score += bossBonus;
    st.boss = null;
    st.enemies = [];
    st.bullets = [];
    st.phase = "upgrade";
    upgradeLockUntil = performance.now() + 350;
    playJackpot(true);
    emitLiveScore();
    persistCheckpoint();

    const picks = [...RUSH_UPGRADES].sort(() => Math.random() - 0.5).slice(0, 3);
    elOverlay.style.display = "flex";
    elOverlay.innerHTML = `
      <div style="width:100%;max-width:420px;text-align:center">
        <div style="font-size:12px;font-weight:900;color:#86efac;letter-spacing:1px;margin-bottom:4px">👑 ${zh ? `第 ${st.stage} 关 Boss 击破！+${bossBonus.toLocaleString()} 分` : `STAGE ${st.stage} BOSS CLEARED! +${bossBonus}`}</div>
        <h3 style="margin:0 0 12px;color:var(--gold);font-size:18px">${zh ? "战后军备三选一（快捷键 1 / 2 / 3）" : "Choose 1 Upgrade (Keys 1 / 2 / 3)"}</h3>
        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">
          ${picks
            .map(
              (u, idx) => `
              <button type="button" class="surv-up-card" data-rsh-up="${idx}" style="border-color:${u.color}88">
                <div style="font-size:10px;color:#94a3b8;margin-bottom:3px">[${idx + 1}]</div>
                <div style="font-size:28px;line-height:1.1;margin-bottom:4px">${u.icon}</div>
                <div style="font-size:13px;font-weight:900;color:#fff;margin-bottom:4px">${zh ? u.zh : u.en}</div>
                <div style="font-size:10.5px;color:#cbd5e1;line-height:1.35">${zh ? u.desc_zh : u.desc_en}</div>
              </button>`
            )
            .join("")}
        </div>
      </div>
    `;

    const applyUpgrade = (idx) => {
      if (performance.now() < upgradeLockUntil) return;
      const u = picks[idx];
      if (!u) return;
      if (u.id === "fireRate") st.fireRateMult = +(st.fireRateMult + 0.25).toFixed(2);
      else if (u.id === "spread") st.spreadLv += 1;
      else if (u.id === "pierce") st.pierceLv += 1;
      else if (u.id === "explosive") st.explosiveLv += 1;
      else if (u.id === "dmg") st.dmgMult = +(st.dmgMult + 0.35).toFixed(2);
      else if (u.id === "squad") {
        st.squad = Math.min(180, st.squad + 7);
        st.maxSquadReached = Math.max(st.maxSquadReached, st.squad);
      }
      playPegPowerup();
      elOverlay.style.display = "none";
      prepareStageBoard(st.stage + 1, true);
      persistCheckpoint();
      updateHud();
      renderPropBar();
      emitLiveScore();
    };

    elOverlay.querySelectorAll("[data-rsh-up]").forEach((btn) => {
      btn.onclick = () => applyUpgrade(Number(btn.dataset.rshUp));
    });
    elOverlay._pickHandler = applyUpgrade;
  };

  // 小队归零 -> 结算并向服务端领奖
  const handleGameOver = async () => {
    if (st.finished || st.settling) return;
    st.settling = true;
    st.finished = true;
    st.phase = "gameover";
    st.squad = 0;
    clearArcadeCheckpoint(uid, "rush");

    const won = st.stagesCleared >= 3;
    playVictory(won);
    updateHud();
    emitLiveScore();

    elOverlay.style.display = "flex";
    elOverlay.innerHTML = `<div style="color:var(--gold);font-weight:800">${zh ? "⏳ 正在结算奇珍突围战绩与金粉奖励…" : "⏳ Settling score & rewards…"}</div>`;

    const res = await apiPost("/api/v1/arcade", {
      action: "finish",
      game: "rush",
      run_token: runToken,
      score: st.score,
      metric: st.stagesCleared,
      won,
      telemetry: {
        duration_ms: Math.max(1000, Date.now() - st.startedAt),
        kills: st.kills,
        gates_flipped: st.gatesFlipped,
        max_squad: st.maxSquadReached,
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
      <div style="background:linear-gradient(160deg,#1a1730,#0b0f1e);border:1px solid rgba(251,113,133,.52);border-radius:16px;padding:18px 20px;max-width:340px;width:100%;text-align:center;box-shadow:0 18px 42px rgba(0,0,0,.65)">
        <div style="font-size:38px;line-height:1;margin-bottom:6px">${won ? "👑" : "🔫"}</div>
        <div style="font-size:17px;font-weight:900;color:${won ? "#fde047" : "#fda4af"}">
          ${won ? (zh ? "末日突围大师 · 凯旋结算！" : "Doomsday Master Clear!") : (zh ? `止步第 ${st.stage} 关 · 突围结算` : `Stopped at Stage ${st.stage}`)}
        </div>
        <div style="font-size:34px;font-weight:950;color:#fff;margin:8px 0 4px">${st.score.toLocaleString()} <span style="font-size:13px;color:var(--gold)">PTS</span></div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:10px">
          ${zh
            ? `通关 ${st.stagesCleared} 座 Boss · 最高 ${st.maxSquadReached} 人方阵 · 翻蓝 ${st.gatesFlipped} 门`
            : `${st.stagesCleared} Bosses · Peak ${st.maxSquadReached} Squad · ${st.gatesFlipped} Gates Flipped`}
        </div>
        ${rewardPills.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin-bottom:12px">${rewardPills.join("")}</div>` : ""}
        <div style="display:flex;gap:8px;justify-content:center">
          <button type="button" class="btn blue sm" id="btnRshOverFlex" style="flex:1">📸 ${zh ? "晒战报 / 踢馆" : "Flex / Beat"}</button>
          <button type="button" class="btn sm" id="btnRshOverAgain" style="flex:1">🔫 ${zh ? "再来一局！" : "Play Again"}</button>
        </div>
      </div>
    `;

    elOverlay.querySelector("#btnRshOverFlex").onclick = () => {
      openArcadePosterModal(ctx, {
        gameId: "rush",
        primaryValue: st.score,
        subLine: zh ? `通关 ${st.stagesCleared} 关 · 最高 ${st.maxSquadReached} 人方阵` : `${st.stagesCleared} Stages · Peak ${st.maxSquadReached} Squad`,
        highlightTag: won ? (zh ? "👑 连破 3 关末日突围大师！" : "👑 3-STAGE RUSH MASTER!") : "",
        artifact: heroArt,
      });
    };
    elOverlay.querySelector("#btnRshOverAgain").onclick = () => restartRun();
  };

  const restartRun = async () => {
    clearArcadeCheckpoint(uid, "rush");
    const r = await apiPost("/api/v1/arcade", { action: "start", game: "rush" });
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
    prepareStageBoard(1, false);
    updateHud();
    renderPropBar();
    emitLiveScore();
  };

  // 小队自动连射逻辑（视觉弹道数、真实射速与伤害/门翻蓝威力严格 1:1 匹配）
  const fireSquadVolley = (excessRateMult = 1) => {
    const overdrive = st.overdriveTimer > 0;
    // 随人数阶梯增长弹道（1~5 道）+ 散弹等级（+1~2 道），每发子弹均带确定整数伤害与充能威力
    const baseStreams = st.squad >= 36 ? 5 : st.squad >= 18 ? 4 : st.squad >= 9 ? 3 : st.squad >= 4 ? 2 : 1;
    const visualStreams = baseStreams + Math.min(2, st.spreadLv);
    const totalPower = (1 + st.squad * 0.45) * st.dmgMult * (overdrive ? 1.55 : 1) * excessRateMult;
    const perBulletDmg = Math.max(1, Math.round(totalPower / visualStreams));
    // 每发子弹命中倍增门的充能值：与超出视觉上限的射速倍率严格等比放大，杜绝“射速涨了但门不变快”
    const gatePower = Math.max(0.5, (overdrive ? 1.35 : 1.0) * excessRateMult);
    const pierceLeft = st.pierceLv + (overdrive ? 2 : 0);

    for (let i = 0; i < visualStreams; i++) {
      const t = visualStreams === 1 ? 0 : (i / (visualStreams - 1) - 0.5) * 2;
      const spreadX = t * Math.min(0.28, 0.065 * visualStreams);
      const vnx = st.spreadLv > 0 ? t * 0.14 : 0;
      st.bullets.push({
        nx: Math.max(-0.92, Math.min(0.92, st.squadNx + spreadX)),
        z: 0.96,
        vnx,
        vz: -1.72,
        dmg: perBulletDmg,
        gatePower,
        pierceLeft,
        explosive: st.explosiveLv > 0,
        color: overdrive ? "#fde047" : st.pierceLv > 0 ? "#c084fc" : st.explosiveLv > 0 ? "#fb923c" : "#7dd3fc",
      });
    }
  };

  // 主 60fps 模拟循环
  const step = (dt) => {
    if (st.shake > 0) st.shake = Math.max(0, st.shake - dt * 36);
    if (st.hurtFlash > 0) st.hurtFlash = Math.max(0, st.hurtFlash - dt * 3);
    if (st.overdriveTimer > 0) st.overdriveTimer = Math.max(0, st.overdriveTimer - dt);
    if (st.shieldTimer > 0) st.shieldTimer = Math.max(0, st.shieldTimer - dt);

    // 粒子与飘字更新
    for (let i = st.particles.length - 1; i >= 0; i--) {
      const p = st.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 220 * dt;
      p.life -= dt;
      if (p.life <= 0) st.particles.splice(i, 1);
    }
    for (let i = st.floats.length - 1; i >= 0; i--) {
      const f = st.floats[i];
      f.y -= 38 * dt;
      f.life -= dt;
      if (f.life <= 0) st.floats.splice(i, 1);
    }

    if (st.phase !== "running" && st.phase !== "boss") return;

    // 键盘丝滑横移
    const keyDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (keyDir !== 0) {
      st.targetNx = Math.max(-0.82, Math.min(0.82, st.targetNx + keyDir * 1.9 * dt));
    }
    st.squadNx += (st.targetNx - st.squadNx) * Math.min(1, dt * 18);

    // 地面滚动画线
    st.scrollOffset = (st.scrollOffset + dt * (st.phase === "boss" ? 0.5 : 1.55)) % 1;

    // 持续向前倾泻火力（采用 while 结转余量 + 超上限射速无损折算威力，射速与消减 100% 同步！）
    const effRate = st.fireRateMult * (st.overdriveTimer > 0 ? 2.4 : 1.0);
    const rawInterval = 0.25 / effRate;
    const minVisualInterval = 0.048;
    const actualInterval = Math.max(minVisualInterval, rawInterval);
    const excessRateMult = rawInterval < minVisualInterval ? minVisualInterval / rawInterval : 1;
    st.fireCooldown -= dt;
    let firedThisFrame = 0;
    while (st.fireCooldown <= 0 && firedThisFrame < 3) {
      fireSquadVolley(excessRateMult);
      st.fireCooldown += actualInterval;
      firedThisFrame += 1;
    }

    // 推进冲刺进度 & 按节奏刷出倍增门 / 补给桶 / 诅咒兵潮 / 巡逻路障
    if (st.phase === "running") {
      st.dist += dt * 3.85; // ~26 秒冲到关底 Boss
      st.spawnTimer -= dt;
      if (st.spawnTimer <= 0 && st.dist < STAGE_LENGTH - 8) {
        const pattern = st.waveCursor % 4;
        st.waveCursor += 1;
        if (pattern === 0) {
          spawnGatePair(0.04);
          st.spawnTimer = 2.4;
        } else if (pattern === 1) {
          spawnEnemySquad(0.04);
          if (Math.random() < 0.72) spawnRelicBarrel(0.07);
          st.spawnTimer = 2.1;
        } else if (pattern === 2) {
          spawnGatePair(0.04);
          if (st.stage >= 2 && Math.random() < 0.6) spawnHazard(0.14);
          st.spawnTimer = 2.3;
        } else {
          spawnEnemySquad(0.04);
          spawnEnemySquad(0.12);
          st.spawnTimer = 2.3;
        }
      }
      if (st.dist >= STAGE_LENGTH && st.gates.length === 0 && st.enemies.length <= 2) {
        spawnStageBoss();
      }
    }

    // 更新子弹并执行精确碰撞检测
    const hitEnemy = (e, dmg, b) => {
      e.hp -= dmg;
      e.flash = 0.12;
      if (b.explosive) {
        const ep = project(e.nx, e.z);
        spawnParticles(ep.x, ep.y, "#fb923c", 4, 110);
        for (const other of st.enemies) {
          if (other.id !== e.id && other.hp > 0 && Math.abs(other.nx - e.nx) < 0.25 && Math.abs(other.z - e.z) < 0.08) {
            other.hp -= dmg * 0.45;
            other.flash = 0.1;
          }
        }
      }
      if (e.hp <= 0) {
        st.kills += 1;
        st.score += e.kind === "elite" ? 85 : 38;
        const ep = project(e.nx, e.z);
        spawnParticles(ep.x, ep.y, "#f43f5e", 6, 130);
      }
    };

    for (let bi = st.bullets.length - 1; bi >= 0; bi--) {
      const b = st.bullets[bi];
      const prevZ = b.z;
      b.nx += b.vnx * dt;
      b.z += b.vz * dt;
      if (b.z <= 0.02 || Math.abs(b.nx) > 1.05) {
        st.bullets.splice(bi, 1);
        continue;
      }

      // 连续扫描线段碰撞（prevZ -> b.z），彻底杜绝高射速/高帧间隔下子弹穿透门或补给桶漏判！
      const hitsDepth = (targetZ, tol) => b.z <= targetZ + tol && prevZ >= targetZ - tol;
      let consumed = false;

      // 1) 命中 Boss
      if (st.boss && hitsDepth(st.boss.z, 0.07) && Math.abs(b.nx - st.boss.nx) < 0.36) {
        st.boss.hp -= b.dmg;
        st.boss.flash = 0.08;
        st.score += 6;
        const bp = project(b.nx, st.boss.z);
        spawnParticles(bp.x, bp.y, "#fde047", 2, 90);
        consumed = true;
      }

      // 2) 命中敌人兵潮
      if (!consumed) {
        for (let ei = st.enemies.length - 1; ei >= 0; ei--) {
          const e = st.enemies[ei];
          if (e.hp <= 0) continue;
          if (hitsDepth(e.z, 0.045) && Math.abs(b.nx - e.nx) < 0.12) {
            hitEnemy(e, b.dmg, b);
            if (b.pierceLeft > 0) {
              b.pierceLeft -= 1;
            } else {
              consumed = true;
              break;
            }
          }
        }
      }

      // 3) 命中奇珍补给桶（每发命中立减整数血量 + 溅起火花，血量跳动与射速完全同步）
      if (!consumed) {
        for (let ri = st.barrels.length - 1; ri >= 0; ri--) {
          const br = st.barrels[ri];
          if (br.hp <= 0) continue;
          if (hitsDepth(br.z, 0.05) && Math.abs(b.nx - br.nx) < 0.2) {
            br.hp -= b.dmg;
            br.flash = 0.1;
            const hitPt = project(b.nx, br.z);
            spawnParticles(hitPt.x, hitPt.y - 14, "#fde047", 2, 80);
            consumed = true;
            if (br.hp <= 0) {
              const bp = project(br.nx, br.z);
              spawnParticles(bp.x, bp.y, "#f5c542", 16, 180);
              playPegPowerup();
              st.score += 320;
              if (br.rewardKind === "spread") st.spreadLv += 1;
              else if (br.rewardKind === "pierce") st.pierceLv += 1;
              else if (br.rewardKind === "explosive") st.explosiveLv += 1;
              else if (br.rewardKind === "rate") st.fireRateMult = +(st.fireRateMult + 0.2).toFixed(2);
              else if (br.rewardKind === "squad") {
                st.squad = Math.min(180, st.squad + 5);
                st.maxSquadReached = Math.max(st.maxSquadReached, st.squad);
              }
              addFloat(bp.x, bp.y - 16, `🎁 ${br.rewardLabel}`, "#fde047", 15);
              st.barrels.splice(ri, 1);
            }
            break;
          }
        }
      }

      // 4) 命中倍增门（连续扫掠零漏判 + 充能威力严格匹配射速，红门打翻成蓝门爽感拉满！）
      if (!consumed) {
        for (const g of st.gates) {
          if (g.triggered || g.hitsToInc >= 500) continue;
          const inLane = g.lane < 0 ? b.nx < 0 : b.nx >= 0;
          if (inLane && hitsDepth(g.z, 0.035)) {
            g.flash = 0.1;
            const hitPt = project(b.nx, g.z);
            spawnParticles(hitPt.x, hitPt.y - 20, g.val >= 0 ? "#38bdf8" : "#fb7185", 2, 75);
            // 正数超过 +10 后平滑增加单级所需命中数防数值爆炸，红门翻正始终极速响应
            const need = g.val >= 10 ? g.hitsToInc + 2 : g.hitsToInc;
            g.hitAcc += b.gatePower || 1;
            while (g.hitAcc >= need && g.val < 30) {
              g.hitAcc -= need;
              const wasNeg = g.val < 0;
              g.val += 1;
              if (wasNeg && g.val >= 0) {
                st.gatesFlipped += 1;
                st.score += 180;
                playTactic();
                const gp = project(g.nx, g.z);
                spawnParticles(gp.x, gp.y - 20, "#38bdf8", 12, 150);
                addFloat(gp.x, gp.y - 28, zh ? "✨ 翻蓝成功！" : "✨ FLIPPED BLUE!", "#38bdf8", 15);
              } else {
                playPegBounce(Math.min(10, Math.abs(g.val) % 10), g.val >= 0 ? "orange" : "blue");
              }
            }
            consumed = true;
            break;
          }
        }
      }

      if (consumed) st.bullets.splice(bi, 1);
    }

    st.enemies = st.enemies.filter((e) => e.hp > 0);

    // 移动倍增门 & 触发穿越算术效果
    const bridgeSpeed = 0.23 + st.stage * 0.012;
    for (let i = st.gates.length - 1; i >= 0; i--) {
      const g = st.gates[i];
      if (g.flash > 0) g.flash = Math.max(0, g.flash - dt);
      g.z += bridgeSpeed * dt;
      if (!g.triggered && g.z >= 0.96) {
        const playerInLane = g.lane < 0 ? st.squadNx < 0 : st.squadNx >= 0;
        if (playerInLane) {
          // 锁定同组另一扇门，确保每排只能选一边
          for (const other of st.gates) {
            if (other.pairId === g.pairId) other.triggered = true;
          }
          const gp = project(st.squadNx, 0.98);
          if (g.kind === "add") {
            const before = st.squad;
            st.squad = Math.min(180, st.squad + g.val);
            if (g.val >= 0) {
              playFreeBall();
              st.score += 100 + g.val * 25;
              spawnParticles(gp.x, gp.y, "#4ade80", 12, 140);
              addFloat(gp.x, gp.y - 34, `👥 +${g.val}`, "#4ade80", 17);
            } else {
              if (st.shieldTimer > 0) {
                st.squad = before;
                addFloat(gp.x, gp.y - 34, zh ? "🛡️ 护盾格挡！" : "🛡️ SHIELDED!", "#93c5fd", 16);
              } else {
                st.hurtFlash = 0.7;
                st.shake = 9;
                playHit(false);
                addFloat(gp.x, gp.y - 34, `💔 ${g.val}`, "#fb7185", 17);
              }
            }
          } else if (g.kind === "mul") {
            st.squad = Math.min(180, Math.max(2, st.squad * g.val));
            playFeverFanfare();
            st.score += 350;
            spawnParticles(gp.x, gp.y, "#fde047", 18, 170);
            addFloat(gp.x, gp.y - 34, `🔥 兵力 ×${g.val}!`, "#fde047", 18);
          } else if (g.kind === "div") {
            if (st.shieldTimer > 0) {
              addFloat(gp.x, gp.y - 34, zh ? "🛡️ 护盾格挡 ÷2！" : "🛡️ BLOCKED ÷2!", "#93c5fd", 16);
            } else {
              st.squad = Math.max(0, Math.floor(st.squad / g.val));
              st.hurtFlash = 0.9;
              st.shake = 12;
              playHit(true);
              addFloat(gp.x, gp.y - 34, `💔 ÷${g.val}`, "#fb7185", 18);
            }
          } else if (g.kind === "rate") {
            st.fireRateMult = +(st.fireRateMult + g.val / 100).toFixed(2);
            playPegPowerup();
            st.score += 200;
            addFloat(gp.x, gp.y - 34, `🔥 射速 +${g.val}%`, "#fb923c", 16);
          } else if (g.kind === "dmg") {
            st.dmgMult = +(st.dmgMult + g.val / 100).toFixed(2);
            playPegPowerup();
            st.score += 200;
            addFloat(gp.x, gp.y - 34, `⚔️ 攻击 +${g.val}%`, "#fde047", 16);
          }
          st.maxSquadReached = Math.max(st.maxSquadReached, st.squad);
        }
      }
      if (g.z > 1.08 || g.triggered) {
        st.gates.splice(i, 1);
      }
    }

    // 移动补给桶
    for (let i = st.barrels.length - 1; i >= 0; i--) {
      const br = st.barrels[i];
      if (br.flash > 0) br.flash = Math.max(0, br.flash - dt);
      br.z += bridgeSpeed * 0.92 * dt;
      if (br.z > 1.06) st.barrels.splice(i, 1);
    }

    // 移动诅咒兵潮 & 碰撞扣除队员
    for (let i = st.enemies.length - 1; i >= 0; i--) {
      const e = st.enemies[i];
      if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
      e.z += e.speed * dt;
      // 接近玩家时微微追踪玩家位置
      if (e.z > 0.55) {
        e.nx += Math.sign(st.squadNx - e.nx) * 0.25 * dt;
      }
      if (e.z >= 0.95 && Math.abs(e.nx - st.squadNx) < 0.24) {
        const ep = project(e.nx, e.z);
        spawnParticles(ep.x, ep.y, "#f43f5e", 8, 130);
        st.enemies.splice(i, 1);
        if (st.shieldTimer <= 0) {
          st.squad -= e.kind === "elite" ? 2 : 1;
          st.hurtFlash = 0.6;
          st.shake = 7;
          playHit(false);
        }
        continue;
      }
      if (e.z > 1.08) st.enemies.splice(i, 1);
    }

    // 移动锯刃路障（第 2 关+）
    for (let i = st.hazards.length - 1; i >= 0; i--) {
      const hz = st.hazards[i];
      hz.z += bridgeSpeed * 0.95 * dt;
      hz.nx += hz.dir * hz.speed * dt;
      if (hz.nx > 0.65) hz.dir = -1;
      if (hz.nx < -0.65) hz.dir = 1;
      if (hz.z >= 0.96 && Math.abs(hz.nx - st.squadNx) < hz.widthNx / 2 + 0.12) {
        st.hazards.splice(i, 1);
        if (st.shieldTimer <= 0) {
          const loss = Math.max(2, Math.floor(st.squad * 0.22));
          st.squad -= loss;
          st.hurtFlash = 0.8;
          st.shake = 12;
          playHit(true);
          const pp = project(st.squadNx, 0.98);
          addFloat(pp.x, pp.y - 30, `⚙️ 锯刃 -${loss}`, "#f43f5e", 16);
        }
        continue;
      }
      if (hz.z > 1.08) st.hazards.splice(i, 1);
    }

    // Boss 行为：缓慢压近 + 红道预警 + 发射暗影冲击波
    if (st.phase === "boss" && st.boss) {
      const boss = st.boss;
      if (boss.flash > 0) boss.flash = Math.max(0, boss.flash - dt);
      boss.z += (0.022 + st.stage * 0.003) * dt;
      boss.nx = Math.sin(performance.now() / 1100) * 0.28;

      if (boss.telegraphTimer > 0) {
        boss.telegraphTimer -= dt;
        if (boss.telegraphTimer <= 0 && boss.telegraphLane !== null) {
          // 发射冲击波沿预警车道疾驰！
          boss.projectiles.push({ nx: boss.telegraphLane * 0.56, z: boss.z + 0.06, speed: 0.68 + st.stage * 0.06 });
          boss.telegraphLane = null;
          playHit(false);
        }
      } else {
        boss.atkTimer -= dt;
        if (boss.atkTimer <= 0) {
          // 瞄准玩家当前所在车道，给 0.95s 清晰红道预警供走位躲避！
          boss.telegraphLane = st.squadNx < -0.25 ? -1 : st.squadNx > 0.25 ? 1 : 0;
          boss.telegraphTimer = 0.95;
          boss.atkTimer = Math.max(1.8, 2.8 - st.stage * 0.15);
        }
      }

      for (let pi = boss.projectiles.length - 1; pi >= 0; pi--) {
        const pr = boss.projectiles[pi];
        pr.z += pr.speed * dt;
        if (pr.z >= 0.95 && Math.abs(pr.nx - st.squadNx) < 0.28) {
          boss.projectiles.splice(pi, 1);
          if (st.shieldTimer <= 0) {
            const loss = Math.max(2, Math.floor(st.squad * 0.24));
            st.squad -= loss;
            st.hurtFlash = 0.85;
            st.shake = 13;
            playHit(true);
            const pp = project(st.squadNx, 0.98);
            addFloat(pp.x, pp.y - 32, `💥 巨像重击 -${loss}`, "#fb7185", 16);
          }
          continue;
        }
        if (pr.z > 1.08) boss.projectiles.splice(pi, 1);
      }

      if (boss.hp <= 0) {
        openStageClearUpgrade();
        return;
      }
      if (boss.z >= 0.92) {
        // Boss 冲破防线 -> 失败
        st.squad = 0;
      }
    }

    if (st.squad <= 0) {
      handleGameOver();
      return;
    }

    updateHud();
    emitLiveScore();
  };

  // 绘制 60fps 2.5D 午夜博物馆突围长桥
  const render = () => {
    const th = getTheme(st.stage);
    c.save();
    if (st.shake > 0.2) {
      c.translate((Math.random() - 0.5) * st.shake, (Math.random() - 0.5) * st.shake);
    }

    // 1. 深邃夜空背景
    const sky = c.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, th.bg0);
    sky.addColorStop(1, th.bg1);
    c.fillStyle = sky;
    c.fillRect(0, 0, W, H);

    // 2. 2.5D 梯形博物馆大理石长桥
    const tl = project(-1, 0);
    const tr = project(1, 0);
    const bl = project(-1, 1.15);
    const br = project(1, 1.15);

    const floorGrad = c.createLinearGradient(0, Y_TOP, 0, H);
    floorGrad.addColorStop(0, th.floor1);
    floorGrad.addColorStop(1, th.floor0);
    c.fillStyle = floorGrad;
    c.beginPath();
    c.moveTo(tl.x, tl.y);
    c.lineTo(tr.x, tr.y);
    c.lineTo(br.x, br.y);
    c.lineTo(bl.x, bl.y);
    c.closePath();
    c.fill();

    // 横向滚动地砖线（制造高速奔跑纵深感！）
    c.strokeStyle = "rgba(148, 163, 184, 0.14)";
    c.lineWidth = 1.2;
    for (let i = 0; i < 10; i++) {
      const z = ((i + st.scrollOffset) / 10) * 1.12;
      const a = project(-1, z);
      const b = project(1, z);
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
    }

    // 桥面中轴虚线 & 鎏金两侧护栏
    c.save();
    c.setLineDash([8, 8]);
    c.strokeStyle = "rgba(245, 197, 66, 0.24)";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(W / 2, Y_TOP);
    c.lineTo(W / 2, H);
    c.stroke();
    c.restore();

    c.strokeStyle = th.accent;
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(tl.x, tl.y);
    c.lineTo(bl.x, bl.y);
    c.moveTo(tr.x, tr.y);
    c.lineTo(br.x, br.y);
    c.stroke();

    // 3. Boss 红道预警区（地面发光红带，极易看清躲避！）
    if (st.boss && st.boss.telegraphLane !== null) {
      const ln = st.boss.telegraphLane;
      const nL = ln * 0.56 - 0.24;
      const nR = ln * 0.56 + 0.24;
      const p1 = project(nL, st.boss.z);
      const p2 = project(nR, st.boss.z);
      const p3 = project(nR, 1.08);
      const p4 = project(nL, 1.08);
      c.fillStyle = `rgba(244, 63, 94, ${0.22 + 0.14 * Math.sin(performance.now() / 60)})`;
      c.beginPath();
      c.moveTo(p1.x, p1.y);
      c.lineTo(p2.x, p2.y);
      c.lineTo(p3.x, p3.y);
      c.lineTo(p4.x, p4.y);
      c.closePath();
      c.fill();
    }

    // 4. 收集所有 2.5D 实体并按深度 z 从远到近排序绘制（近大远小绝不穿帮！）
    const drawList = [];
    for (const g of st.gates) drawList.push({ z: g.z, type: "gate", obj: g });
    for (const brObj of st.barrels) drawList.push({ z: brObj.z, type: "barrel", obj: brObj });
    for (const e of st.enemies) drawList.push({ z: e.z, type: "enemy", obj: e });
    for (const hz of st.hazards) drawList.push({ z: hz.z, type: "hazard", obj: hz });
    if (st.boss) {
      drawList.push({ z: st.boss.z, type: "boss", obj: st.boss });
      for (const pr of st.boss.projectiles) drawList.push({ z: pr.z, type: "bossProj", obj: pr });
    }
    drawList.sort((a, b) => a.z - b.z);

    for (const item of drawList) {
      if (item.type === "gate") {
        const g = item.obj;
        const p = project(g.nx, g.z);
        const gw = p.halfW * 0.92;
        const gh = Math.max(22, 68 * p.scale);
        const isGood = g.kind === "mul" || g.kind === "rate" || g.kind === "dmg" || (g.kind === "add" && g.val >= 0);
        const fillCol = g.kind === "mul" ? "rgba(245, 197, 66, 0.38)" : isGood ? "rgba(56, 189, 248, 0.36)" : "rgba(244, 63, 94, 0.42)";
        const strokeCol = g.kind === "mul" ? "#fde047" : isGood ? "#38bdf8" : "#fb7185";

        c.save();
        c.fillStyle = g.flash > 0 ? "rgba(255,255,255,0.55)" : fillCol;
        c.strokeStyle = strokeCol;
        c.lineWidth = Math.max(1.5, 3 * p.scale);
        c.beginPath();
        c.roundRect(p.x - gw / 2, p.y - gh, gw, gh, Math.max(4, 10 * p.scale));
        c.fill();
        c.stroke();

        // 门牌发光大字
        const fontSize = Math.max(11, Math.round(24 * p.scale));
        c.font = `950 ${fontSize}px system-ui, sans-serif`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.lineWidth = Math.max(2, 3.5 * p.scale);
        c.strokeStyle = "rgba(5,8,18,0.9)";
        const lbl = formatGateLabel(g);
        c.strokeText(lbl, p.x, p.y - gh * 0.52);
        c.fillStyle = "#ffffff";
        c.fillText(lbl, p.x, p.y - gh * 0.52);

        // 红门可射提示小标签 + 实时子弹充能条（每发子弹命中立刻填格，视觉与数值 100% 同步）
        if (g.hitsToInc < 500 && g.val < 30 && p.scale > 0.35) {
          const need = g.val >= 10 ? g.hitsToInc + 2 : g.hitsToInc;
          const pct = Math.max(0, Math.min(1, g.hitAcc / Math.max(1, need)));
          const barW = gw * 0.72;
          const barH = Math.max(3, 5 * p.scale);
          const bx = p.x - barW / 2;
          const by = p.y - barH - 4 * p.scale;
          c.fillStyle = "rgba(0,0,0,0.5)";
          c.fillRect(bx, by, barW, barH);
          c.fillStyle = isGood ? "#7dd3fc" : "#fde047";
          c.fillRect(bx, by, barW * pct, barH);
        }
        if (!isGood && g.kind === "add" && p.scale > 0.45) {
          c.font = `800 ${Math.max(9, Math.round(11 * p.scale))}px system-ui, sans-serif`;
          c.fillStyle = "#fecdd3";
          c.fillText(zh ? "🔫 集火翻蓝" : "🔫 SHOOT!", p.x, p.y - gh * 0.22);
        }
        c.restore();
      } else if (item.type === "barrel") {
        const brObj = item.obj;
        const p = project(brObj.nx, brObj.z);
        const bw = Math.max(22, 62 * p.scale);
        const bh = Math.max(24, 66 * p.scale);
        const art = artifacts[brObj.artIdx % Math.max(1, artifacts.length)];
        const img = art ? imgCache.get(art.iid) : null;

        c.save();
        c.beginPath();
        c.roundRect(p.x - bw / 2, p.y - bh, bw, bh, Math.max(5, 10 * p.scale));
        c.clip();
        c.fillStyle = "#312008";
        c.fillRect(p.x - bw / 2, p.y - bh, bw, bh);
        if (img && img.complete && img.naturalWidth > 0) {
          c.globalAlpha = 0.72;
          c.drawImage(img, p.x - bw / 2, p.y - bh, bw, bh);
          c.globalAlpha = 1;
        }
        c.fillStyle = brObj.flash > 0 ? "rgba(255,255,255,0.55)" : "rgba(10,14,26,0.45)";
        c.fillRect(p.x - bw / 2, p.y - bh, bw, bh);
        c.restore();

        c.strokeStyle = "#f5c542";
        c.lineWidth = Math.max(1.5, 2.5 * p.scale);
        c.beginPath();
        c.roundRect(p.x - bw / 2, p.y - bh, bw, bh, Math.max(5, 10 * p.scale));
        c.stroke();

        // 桶顶奖励名 + 剩余血量
        c.font = `900 ${Math.max(10, Math.round(16 * p.scale))}px system-ui, sans-serif`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.strokeStyle = "#000";
        c.lineWidth = 3;
        c.strokeText(String(Math.ceil(brObj.hp)), p.x, p.y - bh * 0.45);
        c.fillStyle = "#fff";
        c.fillText(String(Math.ceil(brObj.hp)), p.x, p.y - bh * 0.45);

        if (p.scale > 0.42) {
          c.font = `800 ${Math.max(9, Math.round(11 * p.scale))}px system-ui, sans-serif`;
          c.fillStyle = "#fde047";
          c.fillText(brObj.rewardLabel, p.x, p.y - bh - 9 * p.scale);
        }
      } else if (item.type === "enemy") {
        const e = item.obj;
        const p = project(e.nx, e.z);
        const rad = Math.max(6, (e.kind === "elite" ? 19 : 14) * p.scale);
        c.save();
        // 阴影
        c.fillStyle = "rgba(0,0,0,0.42)";
        c.beginPath();
        c.ellipse(p.x, p.y, rad * 0.9, rad * 0.35, 0, 0, Math.PI * 2);
        c.fill();

        // 诅咒石像兵体
        c.fillStyle = e.flash > 0 ? "#ffffff" : e.kind === "elite" ? "#a855f7" : "#e11d48";
        c.beginPath();
        c.arc(p.x, p.y - rad, rad, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = e.kind === "elite" ? "#fde047" : "#fda4af";
        c.lineWidth = Math.max(1, 2 * p.scale);
        c.stroke();

        // 发光双眼
        c.fillStyle = "#fde047";
        c.beginPath();
        c.arc(p.x - rad * 0.3, p.y - rad * 1.05, Math.max(1.5, rad * 0.16), 0, Math.PI * 2);
        c.arc(p.x + rad * 0.3, p.y - rad * 1.05, Math.max(1.5, rad * 0.16), 0, Math.PI * 2);
        c.fill();
        c.restore();
      } else if (item.type === "hazard") {
        const hz = item.obj;
        const p = project(hz.nx, hz.z);
        const hw = hz.widthNx * p.halfW;
        const hh = Math.max(10, 22 * p.scale);
        c.save();
        c.fillStyle = "#be123c";
        c.strokeStyle = "#fde047";
        c.lineWidth = 2;
        c.beginPath();
        c.roundRect(p.x - hw / 2, p.y - hh, hw, hh, 6);
        c.fill();
        c.stroke();
        c.fillStyle = "#fff";
        c.font = `900 ${Math.max(10, Math.round(13 * p.scale))}px system-ui, sans-serif`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText("⚙️ DANGER", p.x, p.y - hh / 2);
        c.restore();
      } else if (item.type === "boss") {
        const boss = item.obj;
        const p = project(boss.nx, boss.z);
        const bw = Math.max(66, 138 * p.scale);
        const bh = Math.max(66, 138 * p.scale);
        const art = artifacts[boss.artIdx % Math.max(1, artifacts.length)];
        const img = art ? imgCache.get(art.iid) : null;

        c.save();
        c.shadowColor = "#f43f5e";
        c.shadowBlur = 22;
        c.beginPath();
        c.roundRect(p.x - bw / 2, p.y - bh, bw, bh, 16);
        c.clip();
        c.fillStyle = "#3b0764";
        c.fillRect(p.x - bw / 2, p.y - bh, bw, bh);
        if (img && img.complete && img.naturalWidth > 0) {
          c.drawImage(img, p.x - bw / 2, p.y - bh, bw, bh);
        }
        if (boss.flash > 0) {
          c.fillStyle = "rgba(255,255,255,0.55)";
          c.fillRect(p.x - bw / 2, p.y - bh, bw, bh);
        }
        c.restore();

        c.strokeStyle = "#f5c542";
        c.lineWidth = 3;
        c.beginPath();
        c.roundRect(p.x - bw / 2, p.y - bh, bw, bh, 16);
        c.stroke();

        // Boss 血条与大字
        const pct = Math.max(0, Math.min(1, boss.hp / boss.maxHp));
        c.fillStyle = "rgba(0,0,0,0.75)";
        c.fillRect(p.x - bw / 2, p.y - bh - 16, bw, 10);
        c.fillStyle = "#f43f5e";
        c.fillRect(p.x - bw / 2 + 1, p.y - bh - 15, (bw - 2) * pct, 8);
        c.fillStyle = "#fde047";
        c.font = "900 12px system-ui, sans-serif";
        c.textAlign = "center";
        c.fillText(`👑 ${Math.max(0, Math.ceil(boss.hp))}`, p.x, p.y - bh - 22);
      } else if (item.type === "bossProj") {
        const pr = item.obj;
        const p = project(pr.nx, pr.z);
        const r = Math.max(8, 22 * p.scale);
        c.save();
        c.fillStyle = "#f43f5e";
        c.shadowColor = "#f43f5e";
        c.shadowBlur = 14;
        c.beginPath();
        c.arc(p.x, p.y - r * 0.7, r, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#fde047";
        c.beginPath();
        c.arc(p.x, p.y - r * 0.7, r * 0.48, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    }

    // 5. 绘制密集弹幕
    for (const b of st.bullets) {
      const p = project(b.nx, b.z);
      const len = Math.max(6, 15 * p.scale);
      c.save();
      c.strokeStyle = b.color;
      c.lineWidth = Math.max(2, 3.6 * p.scale);
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(p.x, p.y);
      c.lineTo(p.x, p.y - len);
      c.stroke();
      c.restore();
    }

    // 6. 绘制玩家奇珍卫士方阵（最多绘制 32 个小人呈紧凑菱形方阵 + 顶标精确总人数！）
    const playerBase = project(st.squadNx, 1);
    const visCount = Math.min(32, Math.max(0, st.squad));
    for (let i = visCount - 1; i >= 0; i--) {
      const ring = Math.floor(Math.sqrt(i));
      const ang = i * 2.39996; // 黄金角排布，自然饱满不重叠！
      const ox = Math.cos(ang) * Math.min(38, ring * 8.5);
      const oy = Math.sin(ang) * Math.min(18, ring * 4.2);
      const gx = playerBase.x + ox;
      const gy = playerBase.y + oy;

      c.fillStyle = st.overdriveTimer > 0 ? "#fde047" : "#38bdf8";
      c.beginPath();
      c.arc(gx, gy - 8, 6.5, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = "#ffffff";
      c.lineWidth = 1.4;
      c.stroke();
    }

    // 护盾光环
    if (st.shieldTimer > 0) {
      c.save();
      c.strokeStyle = "#4ade80";
      c.lineWidth = 3;
      c.shadowColor = "#4ade80";
      c.shadowBlur = 14;
      c.beginPath();
      c.ellipse(playerBase.x, playerBase.y - 6, 46, 26, 0, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }

    // 小队精确人数鎏金头标
    c.save();
    c.fillStyle = "rgba(8, 13, 28, 0.88)";
    c.strokeStyle = st.overdriveTimer > 0 ? "#fde047" : "#4ade80";
    c.lineWidth = 1.8;
    c.beginPath();
    c.roundRect(playerBase.x - 30, playerBase.y + 18, 60, 22, 11);
    c.fill();
    c.stroke();
    c.fillStyle = "#ffffff";
    c.font = "900 13px system-ui, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(`👥 ${st.squad}`, playerBase.x, playerBase.y + 29);
    c.restore();

    // 7. 粒子与飘字
    for (const p of st.particles) {
      c.globalAlpha = Math.max(0, p.life / p.maxLife);
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;

    for (const f of st.floats) {
      c.globalAlpha = Math.max(0, f.life / f.maxLife);
      c.font = `900 ${f.size}px system-ui, sans-serif`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.lineWidth = 3;
      c.strokeStyle = "rgba(4,7,15,0.88)";
      c.strokeText(f.text, f.x, f.y);
      c.fillStyle = f.color;
      c.fillText(f.text, f.x, f.y);
    }
    c.globalAlpha = 1;

    // 8. 顶部半透明进度条 & 受击红闪
    c.fillStyle = "rgba(8, 12, 24, 0.72)";
    c.fillRect(0, 0, W, 38);
    c.fillStyle = "#e2e8f0";
    c.font = "800 12px system-ui, sans-serif";
    c.textAlign = "left";
    c.textBaseline = "middle";
    c.fillText(zh ? th.name_zh : th.name_en, 14, 19);
    c.textAlign = "right";
    c.fillStyle = "#fde047";
    c.fillText(
      st.phase === "boss" ? (zh ? "👑 BOSS 决战！" : "👑 BOSS FIGHT!") : `${Math.min(100, Math.round(st.dist))}%`,
      W - 14,
      19
    );

    if (st.hurtFlash > 0) {
      c.fillStyle = `rgba(244, 63, 94, ${Math.min(0.32, st.hurtFlash * 0.35)})`;
      c.fillRect(0, 0, W, H);
    }

    c.restore();
  };

  // 指针左右拖拽丝滑操控（1:1 映射桥面横向范围）
  const steerFromClientX = (clientX) => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const x = ((clientX - rect.left) / rect.width) * W;
    const nx = (x - W / 2) / (W_BOT / 2);
    st.targetNx = Math.max(-0.82, Math.min(0.82, nx));
  };

  canvas.addEventListener("pointerdown", (ev) => {
    if (st.phase === "upgrade" || st.phase === "gameover") return;
    if (st.phase === "ready") startSprintIfReady();
    canvas.setPointerCapture?.(ev.pointerId);
    isDragging = true;
    steerFromClientX(ev.clientX);
  });
  canvas.addEventListener("pointermove", (ev) => {
    if (st.phase !== "running" && st.phase !== "boss") return;
    if (isDragging) steerFromClientX(ev.clientX);
  });
  const endDrag = () => {
    isDragging = false;
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  btnStart.onclick = () => startSprintIfReady();
  mount.querySelector("#btnRshRestart").onclick = () => restartRun();

  const onKeyDown = (ev) => {
    if (!document.body.contains(canvas) || disposed) return;
    if (ev.target && ["INPUT", "TEXTAREA", "SELECT"].includes(ev.target.tagName)) return;
    const k = ev.key.toLowerCase();
    if (st.phase === "upgrade" && ["1", "2", "3"].includes(k)) {
      ev.preventDefault();
      elOverlay._pickHandler?.(Number(k) - 1);
      return;
    }
    if (k === "a" || k === "arrowleft") {
      keys.left = true;
      if (st.phase === "ready") startSprintIfReady();
    } else if (k === "d" || k === "arrowright") {
      keys.right = true;
      if (st.phase === "ready") startSprintIfReady();
    } else if (k === " " && st.phase === "ready") {
      ev.preventDefault();
      startSprintIfReady();
    } else if (k === "q") {
      ev.preventDefault();
      triggerProp("airstrike");
    } else if (k === "e") {
      ev.preventDefault();
      triggerProp("squad_boost");
    } else if (k === "r") {
      ev.preventDefault();
      triggerProp("overdrive");
    }
  };
  const onKeyUp = (ev) => {
    const k = ev.key.toLowerCase();
    if (k === "a" || k === "arrowleft") keys.left = false;
    if (k === "d" || k === "arrowright") keys.right = false;
  };
  const onFlush = () => persistCheckpoint();

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("cc-arcade-flush", onFlush);
  window.addEventListener("beforeunload", onFlush);

  const loop = (ts) => {
    if (disposed || !document.body.contains(canvas)) {
      disposed = true;
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("cc-arcade-flush", onFlush);
      window.removeEventListener("beforeunload", onFlush);
      cancelAnimationFrame(rafId);
      return;
    }
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    step(dt);
    render();
    rafId = requestAnimationFrame(loop);
  };

  updateHud();
  renderPropBar();
  emitLiveScore();
  if (restoredFromCp) {
    ctx.toast(zh ? `⏸ 已恢复《奇珍突围》第 ${st.stage} 关进度！` : `⏸ Resumed Curio Rush Stage ${st.stage}!`);
  }
  rafId = requestAnimationFrame(loop);
}
