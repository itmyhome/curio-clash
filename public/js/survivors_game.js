// V2.5 ⚔️ 《博物馆午夜割草（Museum Survivors）》移动端深度适配 + 进化三选一交互重构
// 1) 手机竖屏自动切换 460×560 饱满竖屏视野（桌面 760×520 宽屏）+ 单行紧凑 HUD 省出超大游戏画面
// 2) 全屏居中独立进化三选一弹窗（彻底告别画布内裁切滚动）+ 350ms 防走位误触锁 + 键盘 1/2/3 秒选 + 已有武器对照
import { apiPost } from "./api.js";
import { clearArcadeCheckpoint, loadArcadeCheckpoint, saveArcadeCheckpoint } from "./arcade_save.js";
import { openArcadePosterModal } from "./arcade_share.js";
import { playBigScore, playFeverFanfare, playHit, playPegBounce, playPegPowerup, playScoreTick } from "./duel_sfx.js";
import { esc } from "./i18n.js";

const MAX_DUST_BUYS = 3;
const MAX_WEAPON_LV = 6; // Lv.6 为金色觉醒超武！

// 3 大递进主题展厅 + 第 4 厅起自动进入无尽午夜噩梦模式
const SURV_STAGES = [
  {
    stage: 1,
    icon: "🏺",
    zh: "第 1 厅 · 古埃及夜巡",
    en: "Hall 1 · Egyptian Night",
    bossSec: 55,
    swarmSec: 32,
    hpScale: 0.88,
    speedScale: 1.0,
    maxEnemies: 65,
    spawnMin: 22,
    scoreMult: 1.0,
    bgInner: "#141f3a",
    bgOuter: "#070b15",
    accent: "#f5c542",
    boss: {
      icon: "👑",
      zh: "黄金法老王 BOSS",
      en: "GOLDEN PHARAOH",
      hp: 1550,
      speed: 1.52,
      dmg: 14,
      r: 34,
      fill: "#451a03",
      ring: "#fde047",
      artIdx: 5,
      score: 5000,
      radialCount: 8,
      dashSpeed: 5.0,
    },
  },
  {
    stage: 2,
    icon: "⚔️",
    zh: "第 2 厅 · 中世纪盔甲厅",
    en: "Hall 2 · Medieval Armory",
    bossSec: 55,
    swarmSec: 28,
    hpScale: 1.45,
    speedScale: 1.14,
    maxEnemies: 84,
    spawnMin: 16,
    scoreMult: 1.5,
    bgInner: "#291522",
    bgOuter: "#0b0710",
    accent: "#fb923c",
    boss: {
      icon: "🛡️",
      zh: "黑曜石重甲骑士 BOSS",
      en: "OBSIDIAN KNIGHT",
      hp: 3400,
      speed: 1.72,
      dmg: 18,
      r: 36,
      fill: "#1f1229",
      ring: "#fb923c",
      artIdx: 1,
      score: 10000,
      radialCount: 10,
      dashSpeed: 5.8,
    },
  },
  {
    stage: 3,
    icon: "🐉",
    zh: "第 3 厅 · 紫禁城午夜秘库",
    en: "Hall 3 · Imperial Vault",
    bossSec: 60,
    swarmSec: 25,
    hpScale: 2.15,
    speedScale: 1.24,
    maxEnemies: 98,
    spawnMin: 13,
    scoreMult: 2.2,
    bgInner: "#241136",
    bgOuter: "#090512",
    accent: "#f43f5e",
    boss: {
      icon: "🐉",
      zh: "镇馆玄铁古龙 BOSS",
      en: "IRON EMPEROR DRAGON",
      hp: 6800,
      speed: 1.88,
      dmg: 22,
      r: 40,
      fill: "#3b0718",
      ring: "#f43f5e",
      artIdx: 3,
      score: 20000,
      radialCount: 12,
      dashSpeed: 6.5,
    },
  },
];

function getStageCfg(stageNum) {
  const s = Math.max(1, Math.floor(Number(stageNum) || 1));
  if (s <= SURV_STAGES.length) return SURV_STAGES[s - 1];
  const extra = s - SURV_STAGES.length;
  const tpl = SURV_STAGES[(s - 1) % SURV_STAGES.length];
  return {
    stage: s,
    icon: "🔥",
    zh: `无尽噩梦 · 第 ${s} 厅`,
    en: `Endless Nightmare · Hall ${s}`,
    bossSec: 60,
    swarmSec: 22,
    hpScale: 2.6 + extra * 1.05,
    speedScale: Math.min(1.65, 1.34 + extra * 0.08),
    maxEnemies: Math.min(130, 110 + extra * 8),
    spawnMin: Math.max(8, 11 - extra),
    scoreMult: Number((2.4 + extra * 0.6).toFixed(1)),
    bgInner: "#2e0c18",
    bgOuter: "#07030a",
    accent: "#fb7185",
    boss: {
      ...tpl.boss,
      zh: `噩梦觉醒 · ${tpl.boss.zh}`,
      en: `NIGHTMARE ${tpl.boss.en}`,
      hp: Math.round(9000 + extra * 4800),
      speed: Math.min(2.45, 2.05 + extra * 0.12),
      dmg: Math.min(40, 28 + extra * 3),
      score: 15000 + extra * 5000,
      radialCount: Math.min(18, 14 + extra * 2),
      dashSpeed: Math.min(8.4, 7.5 + extra * 0.3),
    },
  };
}

const SURV_PROPS = [
  { id: "flash_clear", icon: "💥", key: "q", cost: 25, zh: "闭馆大闪光", en: "Museum Flash", tip_zh: "全屏消弹 + 秒杀普通怪 + 重创精英与 Boss 22% 血量！", tip_en: "Clear bullets + wipe mobs + 22% Boss blast!" },
  { id: "magnet_all", icon: "🧲", key: "e", cost: 20, zh: "全图吸钻", en: "Global Magnet", tip_zh: "2.5 秒全图磁暴，吸光所有经验钻与急救包！", tip_en: "Pull every gem & heal pack on screen!" },
  { id: "pharaoh_shield", icon: "🛡️", key: "r", cost: 30, zh: "法老护盾", en: "Pharaoh Shield", tip_zh: "立回 50% 血 + 5 秒无敌消弹反伤黄金金钟罩！", tip_en: "Heal 50% HP + 5s invincible bullet-proof shield!" },
];

const WEAPON_DEFS = [
  { id: "katana", icon: "⚔️", name_zh: "武士刀飞剑", name_en: "Katana Blades", short_zh: "追踪月牙剑气 · 升阶加飞剑数与穿透", short_en: "Homing blades · +count & pierce" },
  { id: "orbit_shield", icon: "🛡️", name_zh: "中世纪旋转盾", name_en: "Orbiting Shields", short_zh: "环身高速重盾 · 切碎并弹开贴脸怪", short_en: "Spinning shields · knockback & shred" },
  { id: "symphony", icon: "🎻", name_zh: "午夜交响声波", name_en: "Symphony Nova", short_zh: "周期全屏音浪 · 大范围击退重创", short_en: "Periodic AoE shockwave knockback" },
  { id: "vase_bomb", icon: "🏺", name_zh: "青花瓷爆弹", name_en: "Porcelain Bombs", short_zh: "向怪群抛掷爆弹 · 炸开大范围火圈", short_en: "Explosive Ming vases AoE blast" },
  { id: "lightning", icon: "⚡", name_zh: "宙斯连锁雷电", name_en: "Zeus Lightning", short_zh: "高伤天雷直击 · 精英与 BOSS 杀手", short_en: "High-dmg bolts vs elites & Boss" },
  { id: "magnet_heal", icon: "🧲", name_zh: "黄金磁力急救", name_en: "Magnet & Heal", short_zh: "立回 35% 血 + 永久扩大吸钻与移速", short_en: "Heal 35% HP + wider gem magnet & speed" },
];

let loopSeq = 0;

function preloadArtImages(artifacts) {
  return (artifacts || []).map((a) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = a.img_url || `/api/img/${a.iid}`;
    return { img, art: a };
  });
}

export async function mountSurvivorsGame(root, ctx, arcadeState, forceNew = false) {
  const zh = ctx.lang === "zh";
  const mySeq = ++loopSeq;
  const uid = ctx.profile?.id || "";

  // 移除可能残留的旧全屏进化浮层
  document.getElementById("svLevelUpPortal")?.remove();

  if (forceNew) clearArcadeCheckpoint(uid, "survivors");
  const saved = !forceNew ? loadArcadeCheckpoint(uid, "survivors") : null;

  let runToken = saved?.runToken || "";
  let artifacts = saved?.artifacts || [];
  let stats = saved?.stats || arcadeState.stats || ctx.profile?.entitlements?.arcade || {};
  const resumed = Boolean(saved && runToken && Number(saved.elapsed) > 0);

  if (!resumed) {
    root.innerHTML = `<div class="panel" style="text-align:center;padding:28px;color:var(--muted)">⚔️ ${zh ? "正在唤醒午夜博物馆大厅…" : "Preparing Midnight Museum Arena…"}</div>`;
    const useTrial = Boolean(arcadeState?.consumeChallengeTrial);
    if (arcadeState) arcadeState.consumeChallengeTrial = false;
    const startRes = await apiPost("/api/v1/arcade", { action: "start", game: "survivors", challenge_trial: useTrial });
    if (mySeq !== loopSeq || !document.body.contains(root)) return;
    if (!startRes.ok) {
      root.innerHTML = `<div class="panel" style="color:#fca5a5">${esc(startRes.data.error || "Start failed")}</div>`;
      return;
    }
    runToken = startRes.data.run_token;
    artifacts = startRes.data.artifacts || [];
    stats = startRes.data.stats || arcadeState.stats || {};
  }

  const isMobilePortrait = window.innerWidth <= 680;
  const W = isMobilePortrait ? 460 : 760;
  const H = isMobilePortrait ? 560 : 520;
  const artImgs = preloadArtImages(artifacts);

  const savedMm = resumed ? String(Math.floor(saved.elapsed / 60)).padStart(2, "0") : "00";
  const savedSs = resumed ? String(Math.floor(saved.elapsed % 60)).padStart(2, "0") : "00";

  root.innerHTML = `
    <div class="arc-surv-wrap">
      <div class="surv-hud-strip">
        <span class="surv-mini-pill stg" style="border-color:rgba(245,197,66,.45);color:var(--gold)"><strong id="svStage">🏺 第1厅</strong></span>
        <span class="surv-mini-pill hp">❤️ <strong id="svHp">100</strong></span>
        <span class="surv-mini-pill tm">⏱️ <strong id="svTime">00:00</strong></span>
        <span class="surv-mini-pill lv">⚡Lv.<strong id="svLv">1</strong></span>
        <span class="surv-mini-pill kl">💀 <strong id="svKills">0</strong></span>
        <span class="surv-mini-pill bs">🏆 <strong>${(stats.best_survivors || 0).toLocaleString()}</strong></span>
      </div>

      <div class="surv-xp-wrap">
        <div class="progress-bar" style="height:7px;background:#0a1020;border:1px solid #1e2d4d">
          <div class="progress-fill" id="svXpBar" style="width:0%;background:linear-gradient(90deg,#38bdf8,#a855f7,#f5c542)"></div>
        </div>
      </div>

      <div class="pg-canvas-box surv-arena-box" style="aspect-ratio:${W}/${H}">
        <canvas id="svCanvas" width="${W}" height="${H}"></canvas>
        <div class="pg-overlay" id="svOverlay">
          <div class="pg-overlay-card" style="max-width:410px">
            <div style="font-size:34px">${resumed ? "⏸️" : "⚔️"}</div>
            <h3 style="margin:4px 0 6px;color:var(--gold);font-size:17px">
              ${resumed ? (zh ? "已为你暂停保存上次割草进度！" : "Paused Run Restored!") : (zh ? "博物馆午夜割草 · 三大展厅 + 无尽噩梦" : "Museum Survivors · 3 Halls + Endless")}
            </h3>
            <p style="font-size:12px;color:#cbd5e1;margin:0 0 12px;line-height:1.5">
              ${resumed
                ? (zh
                    ? `上次进度：<strong>第 ${saved.stage || 1} 厅</strong> · <strong>${savedMm}:${savedSs}</strong> · <strong>Lv.${saved.level || 1}</strong> · 击杀 <strong>${saved.kills || 0}</strong> · HP <strong>${Math.ceil(saved.player?.hp || 100)}/${saved.player?.maxHp || 100}</strong>（续玩送 0.8s 无敌！）`
                    : `Saved at <strong>Hall ${saved.stage || 1}</strong> · <strong>${savedMm}:${savedSs}</strong> · <strong>Lv.${saved.level || 1}</strong> · <strong>${saved.kills || 0}</strong> kills (+0.8s shield!)`)
                : (zh
                    ? "滑屏摇杆 / WASD 走位躲避<strong>远程弹幕 & 红线冲锋</strong>！连破 <strong>🏺埃及 → ⚔️盔甲 → 🐉秘库</strong> 三大技能 Boss，通关直冲🔥无尽噩梦刷全服榜！"
                    : "Dodge <strong>enemy bullets & telegraphed dashes</strong>! Conquer <strong>3 Museum Halls & Bosses</strong>, then push into 🔥 Endless Nightmare!")}
            </p>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn" id="btnSvStart" style="flex:1;padding:11px 16px;font-size:15px">
                ${resumed ? (zh ? "▶️ 继续战斗！" : "▶️ Resume!") : (zh ? "⚔️ 进入第 1 厅！" : "⚔️ ENTER HALL 1!")}
              </button>
              ${resumed ? `<button class="btn sec" id="btnSvFresh" style="padding:11px 14px">🔄 ${zh ? "重开" : "New"}</button>` : ""}
            </div>
          </div>
        </div>
      </div>

      <div class="surv-prop-strip">
        <div class="arc-prop-grid3" id="svPropGrid" style="flex:1"></div>
        <div class="surv-prop-meta" id="svPropMeta"></div>
      </div>

      <div class="surv-bottom-bar">
        <div class="surv-weapon-slots" id="svWeaponSlots"></div>
        <button class="chip-btn" id="btnSvRestart">🔄 ${zh ? "重开" : "Restart"}</button>
      </div>
    </div>
  `;

  const canvas = root.querySelector("#svCanvas");
  const c2d = canvas.getContext("2d");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  c2d.setTransform(dpr, 0, 0, dpr, 0, 0);

  const stageEl = root.querySelector("#svStage");
  const hpEl = root.querySelector("#svHp");
  const timeEl = root.querySelector("#svTime");
  const lvEl = root.querySelector("#svLv");
  const killsEl = root.querySelector("#svKills");
  const xpBarEl = root.querySelector("#svXpBar");
  const slotsEl = root.querySelector("#svWeaponSlots");
  const overlay = root.querySelector("#svOverlay");

  const keys = new Set();
  let pointerTarget = null;
  let pointerDown = false;
  let pendingLevelUpChoices = null;
  let levelUpUnlockAt = 0;

  // 移动端浮动虚拟拇指摇杆
  const joy = { active: false, ox: 0, oy: 0, cx: 0, cy: 0, maxR: 50 };

  const onKeyDown = (e) => {
    const k = e.key.toLowerCase();
    // 升级弹窗打开时支持按 1 / 2 / 3 键极速进化！
    if (pendingLevelUpChoices && ["1", "2", "3"].includes(k)) {
      if (Date.now() >= levelUpUnlockAt) {
        const idx = Number(k) - 1;
        if (pendingLevelUpChoices[idx]) {
          e.preventDefault();
          applyWeaponUpgrade(pendingLevelUpChoices[idx].id);
        }
      }
      return;
    }
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
      keys.add(k);
      if (document.body.contains(canvas)) e.preventDefault();
    } else if (sim.started && !sim.paused && !sim.ended && document.body.contains(canvas)) {
      if (k === "q") useSurvProp("flash_clear");
      else if (k === "e") useSurvProp("magnet_all");
      else if (k === "r") useSurvProp("pharaoh_shield");
    }
  };
  const onKeyUp = (e) => keys.delete(e.key.toLowerCase());
  const onMouseUp = () => { pointerDown = false; };
  window.addEventListener("keydown", onKeyDown, { passive: false });
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("mouseup", onMouseUp);

  const getPtr = (ev) => {
    const r = canvas.getBoundingClientRect();
    const src = ev.touches && ev.touches[0] ? ev.touches[0] : ev;
    return { x: ((src.clientX - r.left) / r.width) * W, y: ((src.clientY - r.top) / r.height) * H };
  };
  const onTouchStart = (e) => {
    if (e.cancelable) e.preventDefault();
    const pt = getPtr(e);
    joy.active = true;
    joy.ox = pt.x;
    joy.oy = pt.y;
    joy.cx = pt.x;
    joy.cy = pt.y;
  };
  const onTouchMove = (e) => {
    if (e.cancelable) e.preventDefault();
    if (!joy.active) return;
    const pt = getPtr(e);
    joy.cx = pt.x;
    joy.cy = pt.y;
  };
  const onTouchEnd = () => {
    joy.active = false;
  };

  canvas.addEventListener("touchstart", onTouchStart, { passive: false });
  canvas.addEventListener("touchmove", onTouchMove, { passive: false });
  canvas.addEventListener("touchend", onTouchEnd);
  canvas.addEventListener("touchcancel", onTouchEnd);

  const cleanupListeners = () => {
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("mouseup", onMouseUp);
    window.removeEventListener("beforeunload", onBeforeUnload);
    window.removeEventListener("cc-arcade-flush", onBeforeUnload);
    canvas.removeEventListener("touchstart", onTouchStart);
    canvas.removeEventListener("touchmove", onTouchMove);
    canvas.removeEventListener("touchend", onTouchEnd);
    canvas.removeEventListener("touchcancel", onTouchEnd);
    document.getElementById("svLevelUpPortal")?.remove();
  };

  canvas.onmousedown = (e) => { pointerDown = true; pointerTarget = getPtr(e); };
  canvas.onmousemove = (e) => { if (pointerDown || e.buttons === 1) pointerTarget = getPtr(e); };

  const sim = {
    started: false,
    paused: false,
    ended: false,
    settled: false,
    elapsed: 0,
    stage: 1,
    stageElapsed: 0,
    bossesDefeated: 0,
    swarmTriggered: false,
    bannerText: "",
    bannerTicks: 0,
    player: { x: W / 2, y: H / 2, r: 14, hp: 100, maxHp: 100, speed: isMobilePortrait ? 3.2 : 3.45, pickupR: 92, invuln: 0, facing: 0 },
    // 开局持 Lv.1 武士刀 + Lv.1 单面护盾（兼顾第 1 厅爽快清怪与走位空间），最高觉醒至 Lv.6！
    weapons: { katana: 1, orbit_shield: 1, symphony: 0, vase_bomb: 0, lightning: 0, magnet_heal: 0 },
    timers: { katana: 0, symphony: 0, vase_bomb: 0, lightning: 0, spawn: 0 },
    orbitAngle: 0,
    enemies: [],
    enemyBullets: [],
    boss: null,
    bossSpawned: false,
    bossKilled: false,
    bullets: [],
    gems: [],
    explosions: [],
    bolts: [],
    floats: [],
    particles: [],
    level: 1,
    xp: 0,
    xpNeed: 14,
    kills: 0,
    score: 0,
    shake: 0,
    props: { flash_clear: 1, magnet_all: 1, pharaoh_shield: 1 },
    dustBuysUsed: 0,
    buyingProp: false,
    shieldTicks: 0,
    magnetAllTicks: 0,
    flashOverlay: 0,
    milestones: new Set(),
  };

  let skipSaveOnExit = false;
  let resumePendingLevelUp = false;

  // 若存在上次未结束的断点存档，精准恢复展厅阶段、玩家属性、武器等级、刷怪进度与场上文物怪
  if (resumed && saved) {
    sim.elapsed = Math.max(0, Number(saved.elapsed) || 0);
    sim.stage = Math.max(1, Number(saved.stage) || 1);
    sim.stageElapsed = Math.max(0, Number(saved.stageElapsed ?? saved.elapsed) || 0);
    sim.bossesDefeated = Math.max(0, Number(saved.bossesDefeated) || 0);
    sim.swarmTriggered = Boolean(saved.swarmTriggered);
    sim.bossKilled = Boolean(saved.bossKilled || sim.bossesDefeated > 0);
    sim.level = Math.max(1, Number(saved.level) || 1);
    sim.xp = Math.max(0, Number(saved.xp) || 0);
    sim.xpNeed = Math.max(10, Number(saved.xpNeed) || 18);
    sim.kills = Math.max(0, Number(saved.kills) || 0);
    sim.score = Math.max(0, Number(saved.score) || 0);
    sim.bossSpawned = Boolean(saved.bossSpawned);
    sim.orbitAngle = Number(saved.orbitAngle) || 0;
    resumePendingLevelUp = Boolean(saved.pendingLevelUp);
    if (saved.props && typeof saved.props === "object") {
      sim.props = {
        flash_clear: Number.isFinite(Number(saved.props.flash_clear)) ? Math.max(0, Number(saved.props.flash_clear)) : 1,
        magnet_all: Number.isFinite(Number(saved.props.magnet_all)) ? Math.max(0, Number(saved.props.magnet_all)) : 1,
        pharaoh_shield: Number.isFinite(Number(saved.props.pharaoh_shield)) ? Math.max(0, Number(saved.props.pharaoh_shield)) : 1,
      };
    }
    sim.dustBuysUsed = Math.max(0, Number(saved.dustBuysUsed) || 0);
    sim.shieldTicks = Math.max(0, Number(saved.shieldTicks) || 0);
    sim.magnetAllTicks = Math.max(0, Number(saved.magnetAllTicks) || 0);
    if (Array.isArray(saved.milestones)) sim.milestones = new Set(saved.milestones);

    if (saved.player) {
      const rx = typeof saved.player.rx === "number" ? saved.player.rx : 0.5;
      const ry = typeof saved.player.ry === "number" ? saved.player.ry : 0.5;
      sim.player.x = Math.max(20, Math.min(W - 20, rx * W));
      sim.player.y = Math.max(20, Math.min(H - 20, ry * H));
      sim.player.maxHp = Math.max(100, Number(saved.player.maxHp) || 100);
      sim.player.hp = Math.max(1, Math.min(sim.player.maxHp, Number(saved.player.hp) || sim.player.maxHp));
      sim.player.speed = Math.max(2.5, Math.min(4.7, Number(saved.player.speed) || sim.player.speed));
      sim.player.pickupR = Math.max(84, Number(saved.player.pickupR) || 84);
      sim.player.facing = Number(saved.player.facing) || 0;
    }
    if (saved.weapons && typeof saved.weapons === "object") {
      sim.weapons = { ...sim.weapons, ...saved.weapons };
    }
    if (Array.isArray(saved.enemies)) {
      sim.enemies = saved.enemies.slice(0, 110).map((e) => {
        const obj = {
          x: Math.max(14, Math.min(W - 14, (Number(e.rx) || 0.5) * W)),
          y: Math.max(14, Math.min(H - 14, (Number(e.ry) || 0.2) * H)),
          r: Number(e.r) || 14,
          hp: Math.max(1, Number(e.hp) || 20),
          maxHp: Math.max(1, Number(e.maxHp) || 20),
          speed: Number(e.speed) || 1.25,
          dmg: Number(e.dmg) || 10,
          fill: e.fill || "#1e293b",
          ring: e.ring || "#94a3b8",
          icon: e.icon || "🗿",
          artIdx: Number(e.artIdx) || 0,
          role: e.role || "melee",
          elite: Boolean(e.elite),
          isBoss: Boolean(e.isBoss),
          bossNameZh: e.bossNameZh || "",
          bossNameEn: e.bossNameEn || "",
          bossScore: Number(e.bossScore) || 5000,
          radialCount: Number(e.radialCount) || 8,
          dashSpeed: Number(e.dashSpeed) || 5.8,
          skillCd: Math.max(30, Number(e.skillCd) || 90),
          shootCd: Math.max(30, Number(e.shootCd) || 110),
          chargeWarn: 0,
          chargeTicks: 0,
          chargeVx: 0,
          chargeVy: 0,
          enraged: Boolean(e.enraged),
          flash: 0,
          dead: false,
        };
        if (obj.isBoss) sim.boss = obj;
        return obj;
      });
    }
    if (Array.isArray(saved.gems)) {
      sim.gems = saved.gems.slice(-90).map((g) => ({
        x: Math.max(12, Math.min(W - 12, (Number(g.rx) || 0.5) * W)),
        y: Math.max(12, Math.min(H - 12, (Number(g.ry) || 0.5) * H)),
        val: Number(g.val) || 5,
        color: g.color || "#38bdf8",
        heal: Boolean(g.heal),
      }));
    }
  }

  /**
   * 序列化并保存午夜割草断点进度（采用归一化坐标，手机/桌面切换也可无损续玩）
   */
  const saveCp = () => {
    if (skipSaveOnExit || sim.ended || sim.settled || sim.elapsed <= 0) return;
    saveArcadeCheckpoint(uid, "survivors", {
      runToken,
      artifacts,
      stats,
      elapsed: Number(sim.elapsed.toFixed(2)),
      stage: sim.stage,
      stageElapsed: Number(sim.stageElapsed.toFixed(2)),
      bossesDefeated: sim.bossesDefeated,
      swarmTriggered: sim.swarmTriggered,
      bossKilled: sim.bossKilled,
      level: sim.level,
      xp: sim.xp,
      xpNeed: sim.xpNeed,
      kills: sim.kills,
      score: sim.score,
      bossSpawned: sim.bossSpawned,
      orbitAngle: Number(sim.orbitAngle.toFixed(3)),
      pendingLevelUp: Boolean(pendingLevelUpChoices || resumePendingLevelUp),
      props: { ...sim.props },
      dustBuysUsed: sim.dustBuysUsed,
      shieldTicks: sim.shieldTicks,
      magnetAllTicks: sim.magnetAllTicks,
      milestones: [...sim.milestones],
      player: {
        rx: Number((sim.player.x / W).toFixed(4)),
        ry: Number((sim.player.y / H).toFixed(4)),
        hp: Math.ceil(sim.player.hp),
        maxHp: sim.player.maxHp,
        speed: sim.player.speed,
        pickupR: sim.player.pickupR,
        facing: Number(sim.player.facing.toFixed(3)),
      },
      weapons: { ...sim.weapons },
      enemies: sim.enemies
        .filter((e) => !e.dead)
        .slice(0, 110)
        .map((e) => ({
          rx: Number((e.x / W).toFixed(4)),
          ry: Number((e.y / H).toFixed(4)),
          r: e.r,
          hp: Math.ceil(e.hp),
          maxHp: e.maxHp,
          speed: e.speed,
          dmg: e.dmg,
          fill: e.fill,
          ring: e.ring,
          icon: e.icon,
          artIdx: e.artIdx,
          role: e.role || "melee",
          elite: e.elite,
          isBoss: e.isBoss,
          bossNameZh: e.bossNameZh || "",
          bossNameEn: e.bossNameEn || "",
          bossScore: e.bossScore || 0,
          radialCount: e.radialCount || 8,
          dashSpeed: e.dashSpeed || 5.8,
          skillCd: e.skillCd || 90,
          shootCd: e.shootCd || 110,
          enraged: Boolean(e.enraged),
        })),
      gems: sim.gems.slice(-90).map((g) => ({
        rx: Number((g.x / W).toFixed(4)),
        ry: Number((g.y / H).toFixed(4)),
        val: g.val,
        color: g.color,
        heal: g.heal,
      })),
    });
  };

  const onBeforeUnload = () => saveCp();
  window.addEventListener("beforeunload", onBeforeUnload);
  window.addEventListener("cc-arcade-flush", onBeforeUnload);

  const renderWeaponSlots = () => {
    if (!slotsEl) return;
    slotsEl.innerHTML = WEAPON_DEFS.map((w) => {
      const lv = sim.weapons[w.id] || 0;
      if (lv <= 0) return "";
      const isMax = w.id !== "magnet_heal" && lv >= MAX_WEAPON_LV;
      return `<span class="surv-w-pill" style="${isMax ? "border-color:#fde047;color:#fde047;box-shadow:0 0 8px rgba(253,224,71,.3)" : ""}" title="${esc(zh ? w.name_zh : w.name_en)}">${w.icon} <strong>${isMax ? "MAX" : `Lv.${lv}`}</strong></span>`;
    }).join("");
  };

  let lastReportedSvScore = -1;

  const syncHud = () => {
    const stg = getStageCfg(sim.stage);
    if (stageEl) {
      stageEl.textContent = zh
        ? `${stg.icon} ${sim.stage <= 3 ? `第${sim.stage}厅` : `无尽${sim.stage}`}`
        : `${stg.icon} H${sim.stage}`;
    }
    if (hpEl) hpEl.textContent = `${Math.max(0, Math.ceil(sim.player.hp))}/${sim.player.maxHp}`;
    const mm = String(Math.floor(sim.elapsed / 60)).padStart(2, "0");
    const ss = String(Math.floor(sim.elapsed % 60)).padStart(2, "0");
    if (timeEl) timeEl.textContent = `${mm}:${ss}`;
    if (lvEl) lvEl.textContent = String(sim.level);
    if (killsEl) killsEl.textContent = String(sim.kills);
    if (xpBarEl) xpBarEl.style.width = `${Math.min(100, Math.round((sim.xp / sim.xpNeed) * 100))}%`;
    const curTotal = Math.round(sim.score + sim.elapsed * 20);
    if (Math.abs(curTotal - lastReportedSvScore) >= 20 || (curTotal > 0 && lastReportedSvScore <= 0)) {
      lastReportedSvScore = curTotal;
      window.dispatchEvent(new CustomEvent("cc-arcade-score", {
        detail: {
          game: "survivors",
          value: curTotal,
          subLine: zh
            ? `第 ${sim.stage} 厅 · 存活 ${mm}:${ss} · 击杀 ${sim.kills} · 斩 Boss ×${sim.bossesDefeated}`
            : `Hall ${sim.stage} · ${mm}:${ss} · ${sim.kills} Kills · Boss ×${sim.bossesDefeated}`,
          highlightTag: sim.bossesDefeated >= 3
            ? (zh ? `🏆 三厅全破 · 斩 Boss ×${sim.bossesDefeated}！` : `🏆 ALL 3 HALLS CLEARED!`)
            : sim.bossKilled
              ? (zh ? `👑 斩杀 Boss ×${sim.bossesDefeated}！` : `👑 BOSS SLAIN ×${sim.bossesDefeated}!`)
              : "",
          artifact: artifacts[5] || artifacts[0] || null,
        },
      }));
    }
  };
  const svPropGridEl = root.querySelector("#svPropGrid");
  const svPropMetaEl = root.querySelector("#svPropMeta");

  const handleSurvRefill = async (def) => {
    if (sim.ended || sim.buyingProp) return;
    if (sim.dustBuysUsed >= MAX_DUST_BUYS) {
      return ctx.toast(zh ? `⚠️ 本局金粉补货已达上限 (${MAX_DUST_BUYS} 次)` : `⚠️ Refill cap (${MAX_DUST_BUYS}) reached!`);
    }
    const curDust = Number(ctx.profile?.dust) || 0;
    if (curDust < def.cost) {
      return ctx.toast(zh ? `✨ 金粉不足（需要 ${def.cost}，当前 ${curDust}）` : `✨ Need ${def.cost} Dust`);
    }
    sim.buyingProp = true;
    renderSurvProps();
    const res = await apiPost("/api/v1/arcade", {
      action: "buy_prop",
      game: "survivors",
      run_token: runToken,
      prop_id: def.id,
    });
    sim.buyingProp = false;
    if (!res.ok) {
      renderSurvProps();
      return ctx.toast(res.data?.error || (zh ? "补货失败" : "Refill failed"));
    }
    if (res.data.profile) ctx.setProfile(res.data.profile);
    sim.dustBuysUsed = Number(res.data.buys_used) || (sim.dustBuysUsed + 1);
    sim.props[def.id] = (sim.props[def.id] || 0) + 1;
    playPegPowerup();
    ctx.toast(zh ? `✨ 消耗 ${def.cost} 金粉补货「${def.zh} +1」` : `✨ Refilled ${def.en} +1`);
    renderSurvProps();
    saveCp();
  };

  const useSurvProp = (propId) => {
    if (sim.ended) return;
    const def = SURV_PROPS.find((p) => p.id === propId);
    if (!def) return;
    const cnt = sim.props[propId] || 0;
    if (cnt <= 0) {
      handleSurvRefill(def);
      return;
    }
    if (!sim.started) {
      ctx.toast(zh ? "⚔️ 请先点击「开始割草」进入战场再释放道具！" : "⚔️ Enter arena first!");
      return;
    }

    if (propId === "flash_clear") {
      sim.props.flash_clear--;
      sim.flashOverlay = 1;
      sim.shake = 18;
      // 一键清除全屏敌方弹幕，真正成为高难厅救命底牌！
      sim.enemyBullets = [];
      sim.explosions.push({ x: sim.player.x, y: sim.player.y, r: 20, maxR: Math.max(W, H), color: "#fde047", life: 1 });
      playFeverFanfare();
      for (const e of [...sim.enemies]) {
        if (e.dead) continue;
        const dx = e.x - sim.player.x;
        const dy = e.y - sim.player.y;
        const d = Math.hypot(dx, dy) || 1;
        const dmg = e.isBoss ? Math.round(e.maxHp * 0.22) : e.elite ? Math.round(e.maxHp * 0.55) : e.hp + 99;
        damageEnemy(e, dmg, (dx / d) * 32, (dy / d) * 32);
      }
      addDmgFloat(W / 2, H * 0.35, zh ? "💥 闭馆大闪光·消弹清屏!!" : "💥 MUSEUM FLASH·BULLET WIPE!!", "#fde047", true);
      renderSurvProps();
      saveCp();
      return;
    }

    if (propId === "magnet_all") {
      sim.props.magnet_all--;
      sim.magnetAllTicks = Math.max(sim.magnetAllTicks, 150); // 2.5 秒全图磁暴吸钻！
      sim.explosions.push({ x: sim.player.x, y: sim.player.y, r: 16, maxR: 260, color: "#38bdf8", life: 1 });
      playPegPowerup();
      addDmgFloat(sim.player.x, sim.player.y - 28, zh ? "🧲 全图磁暴吸钻！" : "🧲 GLOBAL MAGNET!", "#38bdf8", true);
      renderSurvProps();
      saveCp();
      return;
    }

    if (propId === "pharaoh_shield") {
      sim.props.pharaoh_shield--;
      const healAmt = Math.round(sim.player.maxHp * 0.5);
      sim.player.hp = Math.min(sim.player.maxHp, sim.player.hp + healAmt);
      sim.shieldTicks = Math.max(sim.shieldTicks, 300); // 5 秒黄金法老护盾（无敌 + 撞怪反伤）
      sim.player.invuln = Math.max(sim.player.invuln, 300);
      playFeverFanfare();
      addDmgFloat(sim.player.x, sim.player.y - 28, zh ? `🛡️ 黄金护盾 5s! +${healAmt} HP` : `🛡️ SHIELD 5s! +${healAmt} HP`, "#fde047", true);
      syncHud();
      renderSurvProps();
      saveCp();
    }
  };

  const renderSurvProps = () => {
    if (!svPropGridEl) return;
    const buysLeft = Math.max(0, MAX_DUST_BUYS - sim.dustBuysUsed);
    svPropGridEl.innerHTML = SURV_PROPS.map((p) => {
      const cnt = sim.props[p.id] || 0;
      const active = (p.id === "pharaoh_shield" && sim.shieldTicks > 0) || (p.id === "magnet_all" && sim.magnetAllTicks > 0);
      const canBuy = cnt === 0 && buysLeft > 0;
      const disabled = sim.ended || sim.buyingProp || (cnt === 0 && buysLeft <= 0);
      return `
        <button class="sk-prop-btn compact ${active ? "armed" : ""} ${canBuy ? "refill" : ""}" data-sv-prop="${p.id}" title="${esc(zh ? p.tip_zh : p.tip_en)}" ${disabled ? "disabled" : ""}>
          <div class="sk-prop-top">
            <span class="sk-prop-ico">${p.icon}</span>
            <span class="sk-prop-cnt ${cnt > 0 ? "has" : ""}">${cnt > 0 ? `×${cnt}` : (canBuy ? `✨${p.cost}` : "0")}</span>
          </div>
          <div class="sk-prop-name">${esc(zh ? p.zh : p.en)} <span class="surv-prop-key">${p.key.toUpperCase()}</span></div>
        </button>`;
    }).join("");
    svPropGridEl.querySelectorAll("[data-sv-prop]").forEach((btn) => {
      btn.onclick = () => useSurvProp(btn.dataset.svProp);
    });
    if (svPropMetaEl) {
      const curDust = Number(ctx.profile?.dust) || 0;
      svPropMetaEl.innerHTML = zh
        ? `补货 <strong>${buysLeft}/${MAX_DUST_BUYS}</strong> · ✨${curDust}`
        : `Refill <strong>${buysLeft}/${MAX_DUST_BUYS}</strong> · ✨${curDust}`;
    }
  };

  renderWeaponSlots();
  syncHud();
  renderSurvProps();

  const addParticles = (x, y, color, cnt = 8) => {
    for (let i = 0; i < cnt; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1 + Math.random() * 3.8;
      sim.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, color, size: 2.4 + Math.random() * 2.5 });
    }
  };

  const addDmgFloat = (x, y, txt, color = "#fde047", big = false) => {
    if (sim.floats.length > 42) sim.floats.shift();
    sim.floats.push({ x: x + (Math.random() - 0.5) * 10, y, txt, color, big, life: 1 });
  };

  const advanceToNextStage = () => {
    sim.stage += 1;
    sim.stageElapsed = 0;
    sim.bossSpawned = false;
    sim.swarmTriggered = false;
    sim.boss = null;
    sim.enemies = [];
    sim.enemyBullets = [];
    sim.bullets = [];
    // 过关补给：回复 45% HP + 赠送 1 枚最缺的救命道具 + 2 秒进场无敌！
    const healAmt = Math.round(sim.player.maxHp * 0.45);
    sim.player.hp = Math.min(sim.player.maxHp, sim.player.hp + healAmt);
    sim.player.invuln = 120;
    const pick = [...SURV_PROPS].sort((a, b) => (sim.props[a.id] || 0) - (sim.props[b.id] || 0))[0];
    sim.props[pick.id] = (sim.props[pick.id] || 0) + 1;
    const nextCfg = getStageCfg(sim.stage);
    sim.bannerText = `${nextCfg.icon} ${zh ? nextCfg.zh : nextCfg.en} · ×${nextCfg.scoreMult} PTS!`;
    sim.bannerTicks = 180;
    sim.paused = false;
    overlay.style.display = "none";
    renderSurvProps();
    syncHud();
    playFeverFanfare();
    saveCp();
  };

  const openStageClearModal = (clearedCfg) => {
    sim.paused = true;
    joy.active = false;
    pointerDown = false;
    sim.enemyBullets = [];
    const nextCfg = getStageCfg(sim.stage + 1);
    const curTotal = Math.round(sim.score + sim.elapsed * 20);
    const allThreeDone = sim.stage === 3;
    overlay.style.display = "flex";
    overlay.innerHTML = `
      <div class="pg-overlay-card" style="max-width:410px">
        <div style="font-size:40px">${allThreeDone ? "🏆" : clearedCfg.boss.icon}</div>
        <h3 style="margin:6px 0 4px;color:#fde047">
          ${allThreeDone
            ? (zh ? "🎉 三大展厅全破 · 镇馆战神！" : "🎉 ALL 3 HALLS CONQUERED!")
            : (zh ? `🎉 斩杀【${clearedCfg.boss.zh}】！` : `🎉 ${clearedCfg.boss.en} DEFEATED!`)}
        </h3>
        <div style="font-size:12px;color:#86efac;margin-bottom:6px">
          ${zh ? `当前得分 ${curTotal.toLocaleString()} PTS · 已锁定每周高闪红木箱资格！` : `Score ${curTotal.toLocaleString()} PTS · Weekly Mahogany Crate unlocked!`}
        </div>
        <div style="background:rgba(15,23,42,.85);border:1px solid rgba(245,197,66,.35);border-radius:10px;padding:9px 11px;font-size:12px;color:#cbd5e1;margin-bottom:12px;line-height:1.5;text-align:left">
          <div style="font-weight:800;color:${nextCfg.accent};margin-bottom:3px">${nextCfg.icon} ${zh ? `下一厅：${nextCfg.zh}` : `Next: ${nextCfg.en}`}</div>
          <div>${zh
            ? `• 保留全部武器与等级，立刻 <strong>回复 45% 血量 + 补给 1 枚道具</strong><br>• 怪物与弹幕全面升级，分数倍率提升至 <strong>×${nextCfg.scoreMult}</strong>，即使后续阵亡也保留本局胜场与红木箱！`
            : `• Keep all weapons, <strong>heal 45% HP + 1 free prop</strong><br>• Tougher enemies & bullets, <strong>×${nextCfg.scoreMult} score multiplier</strong>, victory & rewards stay locked!`}</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn sec" id="btnSvCashout" style="flex:1">🏁 ${zh ? "见好就收结算" : "Cash Out Win"}</button>
          <button class="btn" id="btnSvNextStage" style="flex:1.25">🔥 ${sim.stage >= 3 ? (zh ? "冲无尽噩梦！" : "Enter Endless!") : (zh ? `冲第 ${sim.stage + 1} 厅！` : `Enter Hall ${sim.stage + 1}!`)}</button>
        </div>
      </div>`;
    overlay.querySelector("#btnSvCashout").onclick = () => finishSurvivors(true);
    overlay.querySelector("#btnSvNextStage").onclick = () => advanceToNextStage();
  };

  const damageEnemy = (e, dmg, knockX = 0, knockY = 0) => {
    if (e.dead) return;
    e.hp -= dmg;
    e.flash = 5;
    const resist = e.isBoss ? 0.08 : e.elite ? 0.35 : 0.82;
    e.x = Math.max(12, Math.min(W - 12, e.x + knockX * resist));
    e.y = Math.max(12, Math.min(H - 12, e.y + knockY * resist));
    addDmgFloat(e.x, e.y - e.r - 4, String(Math.round(dmg)), dmg >= 35 ? "#fb7185" : "#fef08a", dmg >= 35);
    if (e.hp <= 0) {
      e.dead = true;
      sim.kills++;
      const stg = getStageCfg(sim.stage);
      const basePts = e.isBoss ? (e.bossScore || stg.boss.score) : e.elite ? 200 : e.role === "shooter" || e.role === "charger" ? 65 : 35;
      sim.score += Math.round(basePts * stg.scoreMult);
      addParticles(e.x, e.y, e.isBoss ? "#fde047" : e.ring, e.isBoss ? 48 : 10);
      sim.gems.push({
        x: e.x,
        y: e.y,
        val: e.isBoss ? 30 : e.elite ? 16 : 6,
        color: e.elite || e.isBoss ? "#fde047" : "#38bdf8",
        heal: e.isBoss || (e.elite && Math.random() < 0.45) || (!e.elite && Math.random() < 0.04),
      });
      if (e.isBoss) {
        sim.bossKilled = true;
        sim.bossesDefeated += 1;
        sim.boss = null;
        sim.shake = 22;
        playFeverFanfare();
        openStageClearModal(stg);
      }
    }
  };

  const applyWeaponUpgrade = (wid) => {
    pendingLevelUpChoices = null;
    resumePendingLevelUp = false;
    document.getElementById("svLevelUpPortal")?.remove();
    sim.weapons[wid] = (sim.weapons[wid] || 0) + 1;
    if (wid === "magnet_heal") {
      sim.player.hp = Math.min(sim.player.maxHp, sim.player.hp + 35);
      sim.player.pickupR += 32;
      sim.player.speed = Math.min(4.7, sim.player.speed + 0.24);
    }
    sim.paused = false;
    sim.player.invuln = Math.max(sim.player.invuln, 30); // 选完送 0.5 秒无敌防瞬间挨打！
    playPegPowerup();
    renderWeaponSlots();
    syncHud();
    saveCp();
  };

  /**
   * 独立全屏居中升级三选一弹窗（彻底告别画布内裁切滚动 + 350ms 防走位误触锁 + 单屏完整看清 3 个选项！）
   */
  const openLevelUpModal = () => {
    sim.paused = true;
    joy.active = false;
    pointerDown = false;
    playBigScore();

    const pool = WEAPON_DEFS.filter((w) => w.id === "magnet_heal" || (sim.weapons[w.id] || 0) < MAX_WEAPON_LV);
    const choices = [...pool].sort(() => Math.random() - 0.5).slice(0, 3);
    pendingLevelUpChoices = choices;
    levelUpUnlockAt = Date.now() + 360; // 360ms 防手指滑屏残留误触！

    document.getElementById("svLevelUpPortal")?.remove();
    const portal = document.createElement("div");
    portal.id = "svLevelUpPortal";
    portal.className = "surv-modal-bg";

    const currentOwnedHtml = WEAPON_DEFS.filter((w) => (sim.weapons[w.id] || 0) > 0)
      .map((w) => `<span class="surv-w-pill" style="font-size:11px">${w.icon} Lv.${sim.weapons[w.id]}</span>`)
      .join("");

    portal.innerHTML = `
      <div class="surv-modal-card">
        <div class="surv-modal-head">
          <div>
            <div style="font-size:11px;font-weight:900;letter-spacing:.8px;color:#38bdf8">⚡ LEVEL UP · LV.${sim.level}</div>
            <h3 style="margin:2px 0 0;color:var(--gold);font-size:17px">${zh ? "选择 1 项大都会文物武器进化" : "Choose 1 Artifact Weapon Upgrade"}</h3>
          </div>
          <span class="badge" style="background:rgba(56,189,248,.16);color:#93c5fd">${zh ? "游戏已暂停" : "PAUSED"}</span>
        </div>

        <div class="surv-owned-row">
          <span style="font-size:11px;color:var(--muted)">${zh ? "当前装备：" : "Equipped:"}</span>
          ${currentOwnedHtml}
        </div>

        <div class="surv-choice-list">
          ${choices.map((w, idx) => {
            const curLv = sim.weapons[w.id] || 0;
            const isNew = w.id !== "magnet_heal" && curLv === 0;
            return `
              <button class="surv-choice-row ${isNew ? "is-new" : ""}" data-sv-pick="${w.id}">
                <div class="surv-choice-icon">${w.icon}</div>
                <div class="surv-choice-body">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                    <strong style="font-size:14.5px;color:#fff">${esc(zh ? w.name_zh : w.name_en)}</strong>
                    <span class="badge" style="background:${isNew ? "rgba(74,222,128,.22);color:#86efac" : curLv + 1 >= MAX_WEAPON_LV ? "rgba(251,146,60,.3);color:#fde047" : "rgba(245,197,66,.22);color:#fde047"}">
                      ${w.id === "magnet_heal" ? (zh ? "回血 + 吸铁石" : "Heal + Magnet") : (isNew ? "✨ NEW Lv.1" : curLv + 1 >= MAX_WEAPON_LV ? "🌟 MAX 觉醒!" : `Lv.${curLv} → Lv.${curLv + 1}`)}
                    </span>
                  </div>
                  <div style="font-size:12px;color:#cbd5e1;margin-top:3px">${esc(zh ? w.short_zh : w.short_en)}</div>
                </div>
                <div class="surv-choice-cta">
                  <span class="surv-key-hint">${idx + 1}</span>
                  <span>${zh ? "选择" : "Pick"}</span>
                </div>
              </button>`;
          }).join("")}
        </div>
        <div style="font-size:11px;color:var(--muted);text-align:center;margin-top:10px">
          ${zh ? "💡 选完后赠送 0.5 秒无敌保护 · 电脑端可按键盘 1 / 2 / 3 秒选" : "💡 Grants 0.5s shield after picking · Press 1 / 2 / 3 on desktop"}
        </div>
      </div>`;

    document.body.appendChild(portal);

    portal.querySelectorAll("[data-sv-pick]").forEach((btn) => {
      btn.onclick = () => {
        if (Date.now() < levelUpUnlockAt) return; // 防误触保护
        applyWeaponUpgrade(btn.dataset.svPick);
      };
    });
  };

  const finishSurvivors = async (wonInput) => {
    if (sim.settled) return;
    sim.settled = true;
    sim.ended = true;
    skipSaveOnExit = true;
    clearArcadeCheckpoint(uid, "survivors");
    cleanupListeners();

    // 只要至少斩杀过第 1 厅 Boss，后续在更高展厅或无尽噩梦阵亡也锁定胜场与每周红木箱！
    const won = Boolean(wonInput || sim.bossesDefeated > 0);
    const finalScore = Math.round(sim.score + sim.elapsed * 20);
    const res = await apiPost("/api/v1/arcade", {
      action: "finish",
      game: "survivors",
      run_token: runToken,
      score: finalScore,
      metric: Math.floor(sim.elapsed),
      won,
      telemetry: { elapsed_ms: Math.max(0, Math.round((sim.elapsed || 0) * 1000)) },
    });
    if (res.ok) {
      arcadeState.stats = res.data.stats;
      if (res.data.profile) ctx.setProfile(res.data.profile);
      if (res.data.xp_award) window.dispatchEvent(new CustomEvent("cc-arcade-xp", { detail: res.data.xp_award }));
    }
    const rew = res.data?.rewards || {};
    const titleZh = sim.bossesDefeated >= 3
      ? `🏆 三厅全破 · 斩杀 Boss ×${sim.bossesDefeated}！`
      : won
        ? `👑 凯旋结算 · 斩杀 Boss ×${sim.bossesDefeated}！`
        : `💀 第 ${sim.stage} 厅阵亡 · 割草结算`;
    const titleEn = sim.bossesDefeated >= 3
      ? `🏆 ALL 3 HALLS CLEARED! (Boss ×${sim.bossesDefeated})`
      : won
        ? `👑 VICTORY · ${sim.bossesDefeated} Boss Slain!`
        : `💀 Defeated in Hall ${sim.stage}`;
    const subZh = `抵达第 ${sim.stage} 厅 · 存活 ${Math.floor(sim.elapsed)} 秒 · 击杀 ${sim.kills} · Lv.${sim.level}`;
    const subEn = `Hall ${sim.stage} · ${Math.floor(sim.elapsed)}s · ${sim.kills} Kills · Lv.${sim.level}`;

    overlay.style.display = "flex";
    overlay.innerHTML = `
      <div class="pg-overlay-card" style="max-width:400px">
        <div style="font-size:42px">${sim.bossesDefeated >= 3 ? "🏆" : won ? "👑" : "💀"}</div>
        <h3 style="margin:6px 0;color:${won ? "#fde047" : "#fca5a5"}">${zh ? titleZh : titleEn}</h3>
        <div style="font-size:26px;font-weight:950;color:#fff">${finalScore.toLocaleString()} <span style="font-size:12px;color:var(--gold)">PTS</span></div>
        <div style="font-size:12px;color:#cbd5e1;margin:4px 0 10px">${zh ? subZh : subEn}</div>
        <div style="display:flex;gap:6px;justify-content:center;flex-wrap:wrap;margin-bottom:12px">
          ${rew.xp ? `<span class="badge" style="background:rgba(56,189,248,.22);color:#7dd3fc;padding:4px 9px">⭐ +${rew.xp} XP</span>` : ""}
          ${rew.dust ? `<span class="badge" style="background:rgba(245,197,66,.22);color:#fde047;padding:4px 9px">✨ +${rew.dust} 金粉</span>` : ""}
          ${rew.free_crates ? `<span class="badge" style="background:rgba(34,197,94,.22);color:#86efac;padding:4px 9px">📦 +1 免费木箱！</span>` : ""}
          ${rew.mahogany_crates ? `<span class="badge" style="background:rgba(251,146,60,.28);color:#fed7aa;padding:4px 9px">🪵 +1 高闪红木箱！</span>` : ""}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn blue" id="btnSvPoster" style="flex:1">📸 ${zh ? "晒战报 / 踢馆" : "Flex Poster"}</button>
          <button class="btn" id="btnSvAgain" style="flex:1">⚔️ ${zh ? "再来一局！" : "Play Again!"}</button>
        </div>
      </div>`;
    overlay.querySelector("#btnSvPoster").onclick = () => openArcadePosterModal(ctx, {
      gameId: "survivors",
      primaryValue: finalScore,
      subLine: zh ? subZh : subEn,
      highlightTag: zh ? titleZh : titleEn,
      artifact: artifacts[5] || artifacts[0] || null,
    });
    overlay.querySelector("#btnSvAgain").onclick = () => mountSurvivorsGame(root, ctx, arcadeState, true);
  };

  root.querySelector("#btnSvStart").onclick = () => {
    sim.started = true;
    overlay.style.display = "none";
    if (resumed) {
      sim.player.invuln = Math.max(sim.player.invuln, 48); // 续玩送 0.8s 无敌护盾，绝不刚回来就暴毙！
    }
    playPegPowerup();
    if (resumePendingLevelUp) {
      resumePendingLevelUp = false;
      openLevelUpModal();
    }
  };
  const freshBtn = root.querySelector("#btnSvFresh");
  if (freshBtn) {
    freshBtn.onclick = () => {
      skipSaveOnExit = true;
      clearArcadeCheckpoint(uid, "survivors");
      cleanupListeners();
      mountSurvivorsGame(root, ctx, arcadeState, true);
    };
  }
  root.querySelector("#btnSvRestart").onclick = () => {
    skipSaveOnExit = true;
    clearArcadeCheckpoint(uid, "survivors");
    cleanupListeners();
    mountSurvivorsGame(root, ctx, arcadeState, true);
  };

  const fireEnemyBullet = (x, y, vx, vy, dmg, color = "#fb7185", r = 5.5) => {
    if (sim.enemyBullets.length > 90) sim.enemyBullets.shift();
    sim.enemyBullets.push({ x, y, vx, vy, dmg, color, r, life: 220 });
  };

  const spawnSwarmRing = (stg) => {
    const ringCnt = Math.min(18, 8 + sim.stage * 3);
    const rad = Math.min(W, H) * 0.46;
    for (let i = 0; i < ringCnt; i++) {
      if (sim.enemies.length >= stg.maxEnemies) break;
      const a = (Math.PI * 2 * i) / ringCnt;
      const x = Math.max(18, Math.min(W - 18, sim.player.x + Math.cos(a) * rad));
      const y = Math.max(18, Math.min(H - 18, sim.player.y + Math.sin(a) * rad));
      const hp = Math.round(16 * stg.hpScale * (1 + sim.stageElapsed * 0.015));
      sim.enemies.push({
        x, y, r: 12.5, hp, maxHp: hp,
        speed: 1.4 * stg.speedScale, dmg: 6 + sim.stage * 2,
        fill: "#2e1065", ring: "#f472b6", icon: "⚡", artIdx: 2,
        role: "melee", elite: false, isBoss: false,
        chargeWarn: 0, chargeTicks: 0, chargeVx: 0, chargeVy: 0, shootCd: 999,
        flash: 0, dead: false,
      });
    }
    sim.bannerText = zh ? `⚡ ${stg.zh} · 文物暴动合围！` : `⚡ SWARM AMBUSH!`;
    sim.bannerTicks = 135;
    sim.shake = Math.max(sim.shake, 10);
    playHit(true);
  };

  const spawnEnemy = (isBoss = false, forcedPos = null) => {
    const stg = getStageCfg(sim.stage);
    let x = 0, y = 0;
    if (forcedPos) {
      x = forcedPos.x;
      y = forcedPos.y;
    } else {
      const side = Math.floor(Math.random() * 4);
      if (side === 0) { x = Math.random() * W; y = -26; }
      else if (side === 1) { x = W + 26; y = Math.random() * H; }
      else if (side === 2) { x = Math.random() * W; y = H + 26; }
      else { x = -26; y = Math.random() * H; }
    }

    if (isBoss) {
      const bCfg = stg.boss;
      const b = {
        x: W / 2, y: -44, r: bCfg.r, hp: bCfg.hp, maxHp: bCfg.hp,
        speed: bCfg.speed, dmg: bCfg.dmg,
        fill: bCfg.fill, ring: bCfg.ring, icon: bCfg.icon, artIdx: bCfg.artIdx,
        role: "boss", isBoss: true, elite: true,
        bossNameZh: bCfg.zh, bossNameEn: bCfg.en, bossScore: bCfg.score,
        radialCount: bCfg.radialCount, dashSpeed: bCfg.dashSpeed,
        skillCd: 95, skillSeq: 0,
        chargeWarn: 0, chargeTicks: 0, chargeVx: 0, chargeVy: 0,
        enraged: false, flash: 0, dead: false,
      };
      sim.enemies.push(b);
      sim.boss = b;
      sim.shake = 18;
      sim.bannerText = `${bCfg.icon} ${zh ? bCfg.zh : bCfg.en} ${zh ? "降临！" : "APPROACHES!"}`;
      sim.bannerTicks = 160;
      playFeverFanfare();
      return;
    }

    const waveScale = stg.hpScale * (1 + sim.stageElapsed * 0.018);
    const eliteChance = Math.min(0.24, 0.1 + (sim.stage - 1) * 0.05);
    const elite = (sim.stageElapsed > 18 || sim.stage > 1) && Math.random() < eliteChance;

    // 渐进怪种曲线：
    // - 第 1 厅前 20s 纯近战爽割，20s 起刷少量远程射手（14%），无冲锋小怪（把冲锋留给法老王 Boss）
    // - 第 2 厅解锁红线冲锋铁骑（16%）+ 射手（20%）
    // - 第 3 厅及无尽高压混编（冲锋 20% + 射手 24%）
    const roll = Math.random();
    let role = "melee";
    const chargerProb = sim.stage >= 3 ? 0.2 : sim.stage === 2 ? 0.16 : 0;
    const shooterProb = sim.stage >= 3 ? 0.24 : sim.stage === 2 ? 0.2 : (sim.stageElapsed >= 20 ? 0.14 : 0);
    if (roll < chargerProb) {
      role = "charger";
    } else if (roll < chargerProb + shooterProb) {
      role = "shooter";
    }

    let k;
    if (role === "shooter") {
      k = { icon: "🏹", fill: "#3b0764", ring: "#c084fc", hp: 18, sp: 1.0, r: 13.5, artIdx: 4, dmg: 6 + sim.stage * 2 };
    } else if (role === "charger") {
      k = { icon: "🐂", fill: "#450a0a", ring: "#fb7185", hp: 28, sp: 1.1, r: 15, artIdx: 1, dmg: 9 + sim.stage * 2 };
    } else {
      const melees = [
        { icon: "🗿", fill: "#1e293b", ring: "#94a3b8", hp: 20, sp: 1.15, r: 14, artIdx: 0, dmg: 5 + sim.stage * 2 },
        { icon: "🏺", fill: "#14332a", ring: "#4ade80", hp: 14, sp: 1.52, r: 12.5, artIdx: 2, dmg: 5 + sim.stage * 2 },
        { icon: "🛡️", fill: "#3b1d12", ring: "#fb923c", hp: 30, sp: 0.98, r: 15.5, artIdx: 1, dmg: 7 + sim.stage * 2 },
      ];
      k = melees[Math.floor(Math.random() * melees.length)];
    }

    const hp = Math.round(k.hp * waveScale * (elite ? 2.3 : 1));
    sim.enemies.push({
      x, y,
      r: elite ? k.r + 4.5 : k.r,
      hp, maxHp: hp,
      speed: k.sp * stg.speedScale * (elite ? 1.08 : 1),
      dmg: Math.round(k.dmg * (elite ? 1.3 : 1)),
      fill: elite ? "#2e1065" : k.fill,
      ring: elite ? "#e879f9" : k.ring,
      icon: elite ? "👹" : k.icon,
      artIdx: elite ? 3 : k.artIdx,
      role,
      elite,
      isBoss: false,
      shootCd: 95 + Math.floor(Math.random() * 75),
      chargeWarn: 0,
      chargeTicks: 0,
      chargeVx: 0,
      chargeVy: 0,
      flash: 0,
      dead: false,
    });
  };

  let cpTick = 0;

  const step = () => {
    if (mySeq !== loopSeq || !document.body.contains(canvas)) {
      saveCp();
      cleanupListeners();
      return;
    }

    if (sim.started && !sim.paused && !sim.ended) {
      const stg = getStageCfg(sim.stage);
      sim.elapsed += 1 / 60;
      sim.stageElapsed += 1 / 60;
      if (sim.bannerTicks > 0) sim.bannerTicks--;
      if (sim.shieldTicks > 0) {
        sim.shieldTicks--;
        if (sim.shieldTicks === 0) renderSurvProps();
      }
      if (sim.magnetAllTicks > 0) {
        sim.magnetAllTicks--;
        if (sim.magnetAllTicks === 0) renderSurvProps();
      }
      if (sim.flashOverlay > 0) sim.flashOverlay = Math.max(0, sim.flashOverlay - 0.05);
      cpTick++;
      if (cpTick % 60 === 0) saveCp();
      if (sim.shake > 0) sim.shake = Math.max(0, sim.shake - 0.7);
      if (sim.player.invuln > 0) sim.player.invuln--;

      let mx = 0, my = 0;
      if (keys.has("w") || keys.has("arrowup")) my -= 1;
      if (keys.has("s") || keys.has("arrowdown")) my += 1;
      if (keys.has("a") || keys.has("arrowleft")) mx -= 1;
      if (keys.has("d") || keys.has("arrowright")) mx += 1;
      if (mx === 0 && my === 0 && joy.active) {
        const jdx = joy.cx - joy.ox;
        const jdy = joy.cy - joy.oy;
        const jd = Math.hypot(jdx, jdy);
        if (jd > 6) { mx = jdx / jd; my = jdy / jd; }
      } else if (mx === 0 && my === 0 && pointerDown && pointerTarget) {
        const dx = pointerTarget.x - sim.player.x;
        const dy = pointerTarget.y - sim.player.y;
        const d = Math.hypot(dx, dy);
        if (d > 6) { mx = dx / d; my = dy / d; }
      }
      const ml = Math.hypot(mx, my);
      if (ml > 0) {
        sim.player.x = Math.max(20, Math.min(W - 20, sim.player.x + (mx / ml) * sim.player.speed));
        sim.player.y = Math.max(20, Math.min(H - 20, sim.player.y + (my / ml) * sim.player.speed));
        sim.player.facing = Math.atan2(my, mx);
      }

      sim.timers.spawn--;
      if (sim.timers.spawn <= 0) {
        const count = sim.stage >= 3 ? 4 : sim.stageElapsed > 32 || sim.stage >= 2 ? 3 : sim.stageElapsed > 12 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          if (sim.enemies.length < stg.maxEnemies) spawnEnemy(false);
        }
        sim.timers.spawn = Math.max(stg.spawnMin, Math.round(46 - sim.stage * 4 - sim.stageElapsed * 0.42));
      }
      if (!sim.swarmTriggered && sim.stageElapsed >= stg.swarmSec) {
        sim.swarmTriggered = true;
        spawnSwarmRing(stg);
      }
      if (!sim.bossSpawned && sim.stageElapsed >= stg.bossSec) {
        sim.bossSpawned = true;
        spawnEnemy(true);
      }

      // 武器 1：⚔️ 武士刀月牙飞剑
      const katLv = sim.weapons.katana || 0;
      if (katLv > 0) {
        sim.timers.katana--;
        if (sim.timers.katana <= 0 && sim.enemies.length) {
          sim.timers.katana = Math.max(12, 30 - katLv * 3.5);
          const sorted = [...sim.enemies].sort((a, b) => Math.hypot(a.x - sim.player.x, a.y - sim.player.y) - Math.hypot(b.x - sim.player.x, b.y - sim.player.y));
          const shots = Math.min(katLv, sorted.length);
          for (let i = 0; i < shots; i++) {
            const tgt = sorted[i];
            const ang = Math.atan2(tgt.y - sim.player.y, tgt.x - sim.player.x);
            sim.bullets.push({
              x: sim.player.x, y: sim.player.y,
              vx: Math.cos(ang) * 9.4, vy: Math.sin(ang) * 9.4,
              dmg: 18 + katLv * 5.5, pierce: katLv >= 5 ? 3 : katLv >= 3 ? 2 : 1, hitSet: new Set(), life: 80,
            });
          }
          playScoreTick(2, false);
        }
      }

      // 武器 2：🛡️ 中世纪旋转护盾（Lv.1 起为 1 面护盾，每升一级 +1 面，护身但不至于站撸）
      const shLv = sim.weapons.orbit_shield || 0;
      if (shLv > 0) {
        sim.orbitAngle += 0.056 + shLv * 0.009;
        const cnt = shLv;
        const orbR = 56 + shLv * 4.5;
        for (let i = 0; i < cnt; i++) {
          const a = sim.orbitAngle + (Math.PI * 2 * i) / cnt;
          const sx = sim.player.x + Math.cos(a) * orbR;
          const sy = sim.player.y + Math.sin(a) * orbR;
          for (const e of sim.enemies) {
            if (!e.dead && e.flash <= 0 && Math.hypot(e.x - sx, e.y - sy) < e.r + 14) {
              const dist = Math.hypot(e.x - sim.player.x, e.y - sim.player.y) || 1;
              damageEnemy(e, 11 + shLv * 4.5, ((e.x - sim.player.x) / dist) * 6.5, ((e.y - sim.player.y) / dist) * 6.5);
            }
          }
        }
      }

      // 武器 3：🎻 午夜交响声波
      const symLv = sim.weapons.symphony || 0;
      if (symLv > 0) {
        sim.timers.symphony--;
        if (sim.timers.symphony <= 0) {
          sim.timers.symphony = Math.max(70, 150 - symLv * 16);
          const rad = 112 + symLv * 22;
          sim.explosions.push({ x: sim.player.x, y: sim.player.y, r: 14, maxR: rad, color: "#4ade80", life: 1 });
          playPegBounce(6 + symLv, "orange");
          for (const e of sim.enemies) {
            const d = Math.hypot(e.x - sim.player.x, e.y - sim.player.y);
            if (!e.dead && d < rad) {
              damageEnemy(e, 18 + symLv * 9, ((e.x - sim.player.x) / (d || 1)) * 18, ((e.y - sim.player.y) / (d || 1)) * 18);
            }
          }
        }
      }

      // 武器 4：🏺 青花瓷爆弹
      const bombLv = sim.weapons.vase_bomb || 0;
      if (bombLv > 0) {
        sim.timers.vase_bomb--;
        if (sim.timers.vase_bomb <= 0 && sim.enemies.length) {
          sim.timers.vase_bomb = Math.max(55, 130 - bombLv * 15);
          const tgt = sim.enemies[Math.floor(Math.random() * sim.enemies.length)];
          const rad = 78 + bombLv * 14;
          sim.explosions.push({ x: tgt.x, y: tgt.y, r: 10, maxR: rad, color: "#fb923c", life: 1 });
          sim.shake = Math.max(sim.shake, 5);
          playHit(true);
          for (const e of sim.enemies) {
            if (!e.dead && Math.hypot(e.x - tgt.x, e.y - tgt.y) < rad) {
              damageEnemy(e, 26 + bombLv * 12);
            }
          }
        }
      }

      // 武器 5：⚡ 宙斯连锁雷电
      const ltLv = sim.weapons.lightning || 0;
      if (ltLv > 0) {
        sim.timers.lightning--;
        if (sim.timers.lightning <= 0 && sim.enemies.length) {
          sim.timers.lightning = Math.max(45, 115 - ltLv * 13);
          const strikes = Math.min(ltLv + 1, sim.enemies.length);
          for (let i = 0; i < strikes; i++) {
            const tgt = sim.enemies[Math.floor(Math.random() * sim.enemies.length)];
            sim.bolts.push({ x: tgt.x, y: tgt.y, life: 1 });
            damageEnemy(tgt, 34 + ltLv * 14);
          }
          playScoreTick(12, true);
        }
      }

      for (let i = sim.bullets.length - 1; i >= 0; i--) {
        const b = sim.bullets[i];
        b.x += b.vx; b.y += b.vy; b.life--;
        for (const e of sim.enemies) {
          if (!e.dead && !b.hitSet.has(e) && Math.hypot(e.x - b.x, e.y - b.y) < e.r + 8) {
            b.hitSet.add(e);
            b.pierce--;
            damageEnemy(e, b.dmg, b.vx * 0.4, b.vy * 0.4);
            if (b.pierce <= 0) break;
          }
        }
        if (b.life <= 0 || b.pierce <= 0 || b.x < -30 || b.x > W + 30 || b.y < -30 || b.y > H + 30) {
          sim.bullets.splice(i, 1);
        }
      }

      for (let i = 0; i < sim.enemies.length; i++) {
        const e = sim.enemies[i];
        if (e.dead) continue;
        if (e.flash > 0) e.flash--;
        const dx = sim.player.x - e.x;
        const dy = sim.player.y - e.y;
        const d = Math.hypot(dx, dy) || 1;

        // 1) BOSS 专属多技能 AI（红线冲锋 + 环形/螺旋/扇形弹幕 + 玄铁古龙半血狂暴 + 召唤护卫）
        if (e.isBoss) {
          if (!e.enraged && e.hp <= e.maxHp * 0.5) {
            e.enraged = true;
            e.speed *= 1.18;
            sim.shake = 16;
            addDmgFloat(e.x, e.y - e.r - 18, zh ? "🔥 BOSS 狂暴二阶段！" : "🔥 BOSS ENRAGED!", "#f43f5e", true);
            playFeverFanfare();
          }
          if (e.chargeWarn > 0) {
            e.chargeWarn--;
            if (e.chargeWarn === 0) {
              e.chargeTicks = 28;
              playHit(true);
            }
          } else if (e.chargeTicks > 0) {
            e.chargeTicks--;
            e.x = Math.max(20, Math.min(W - 20, e.x + e.chargeVx));
            e.y = Math.max(20, Math.min(H - 20, e.y + e.chargeVy));
            if (e.chargeTicks % 4 === 0) addParticles(e.x, e.y, e.ring, 2);
          } else {
            e.x += (dx / d) * e.speed;
            e.y += (dy / d) * e.speed;
            e.skillCd = (e.skillCd || 90) - 1;
            if (e.skillCd <= 0) {
              e.skillSeq = (e.skillSeq || 0) + 1;
              const cycle = e.skillSeq % 3;
              if (cycle === 1) {
                // 技能 A：红线预警高速冲锋
                const ang = Math.atan2(dy, dx);
                const dsp = (e.dashSpeed || 6.0) * (e.enraged ? 1.18 : 1);
                e.chargeVx = Math.cos(ang) * dsp;
                e.chargeVy = Math.sin(ang) * dsp;
                e.chargeWarn = e.enraged ? 30 : 40;
              } else if (cycle === 2) {
                // 技能 B：全向/螺旋黄金或猩红弹幕环
                const n = (e.radialCount || 8) + (e.enraged ? 4 : 0);
                const baseA = Math.atan2(dy, dx);
                const bSp = (e.enraged ? 3.55 : 2.95) + sim.stage * 0.15;
                for (let k = 0; k < n; k++) {
                  const a = baseA + (Math.PI * 2 * k) / n;
                  fireEnemyBullet(e.x, e.y, Math.cos(a) * bSp, Math.sin(a) * bSp, Math.round(e.dmg * 0.72), e.ring, 6.2);
                }
                playPegBounce(10, "orange");
              } else {
                // 技能 C：追踪扇形弹幕 + 第 2 厅起召唤护卫精锐
                const baseA = Math.atan2(dy, dx);
                const fan = e.enraged ? 7 : 5;
                const bSp = 3.6 + sim.stage * 0.15;
                for (let k = 0; k < fan; k++) {
                  const off = (k - (fan - 1) / 2) * 0.19;
                  fireEnemyBullet(e.x, e.y, Math.cos(baseA + off) * bSp, Math.sin(baseA + off) * bSp, Math.round(e.dmg * 0.75), "#f43f5e", 6);
                }
                if (sim.stage >= 2 && sim.enemies.length < stg.maxEnemies - 2) {
                  for (let g = 0; g < 2; g++) {
                    const ga = baseA + (g === 0 ? 1.3 : -1.3);
                    spawnEnemy(false, {
                      x: Math.max(24, Math.min(W - 24, e.x + Math.cos(ga) * 55)),
                      y: Math.max(24, Math.min(H - 24, e.y + Math.sin(ga) * 55)),
                    });
                  }
                }
                playHit(true);
              }
              e.skillCd = Math.max(58, (e.enraged ? 82 : 115) - sim.stage * 8);
            }
          }
        } else if (e.role === "charger") {
          // 2) 冲锋铁骑怪：靠近 210px 时蓄力红线预警 0.6s，随后直线猛冲！
          if (e.chargeWarn > 0) {
            e.chargeWarn--;
            if (e.chargeWarn === 0) e.chargeTicks = 24;
          } else if (e.chargeTicks > 0) {
            e.chargeTicks--;
            e.x = Math.max(14, Math.min(W - 14, e.x + e.chargeVx));
            e.y = Math.max(14, Math.min(H - 14, e.y + e.chargeVy));
          } else {
            e.x += (dx / d) * e.speed;
            e.y += (dy / d) * e.speed;
            e.shootCd = (e.shootCd || 90) - 1;
            if (d < 220 && d > 55 && e.shootCd <= 0) {
              const ang = Math.atan2(dy, dx);
              const csp = 5.4 + sim.stage * 0.35;
              e.chargeVx = Math.cos(ang) * csp;
              e.chargeVy = Math.sin(ang) * csp;
              e.chargeWarn = 36;
              e.shootCd = 155;
            }
          }
        } else if (e.role === "shooter") {
          // 3) 远程诅咒祭司/十字弓手：保持中距离停步并向主角发射猩红法球弹幕！
          if (d > 165) {
            e.x += (dx / d) * e.speed;
            e.y += (dy / d) * e.speed;
          } else if (d < 105) {
            e.x = Math.max(14, Math.min(W - 14, e.x - (dx / d) * e.speed * 0.55));
            e.y = Math.max(14, Math.min(H - 14, e.y - (dy / d) * e.speed * 0.55));
          }
          e.shootCd = (e.shootCd || 120) - 1;
          if (e.shootCd <= 0 && d < 350) {
            const ang = Math.atan2(dy, dx);
            const bSp = 2.15 + sim.stage * 0.25;
            fireEnemyBullet(e.x, e.y, Math.cos(ang) * bSp, Math.sin(ang) * bSp, e.dmg, "#e879f9", 5.0);
            if (sim.stage >= 3 || (sim.stage === 2 && e.elite)) {
              fireEnemyBullet(e.x, e.y, Math.cos(ang + 0.24) * bSp, Math.sin(ang + 0.24) * bSp, e.dmg, "#e879f9", 4.6);
              fireEnemyBullet(e.x, e.y, Math.cos(ang - 0.24) * bSp, Math.sin(ang - 0.24) * bSp, e.dmg, "#e879f9", 4.6);
            }
            e.shootCd = Math.max(96, 168 - sim.stage * 14);
          }
        } else {
          // 4) 普通近战追击怪
          e.x += (dx / d) * e.speed;
          e.y += (dy / d) * e.speed;
        }

        if (d < e.r + sim.player.r + (sim.shieldTicks > 0 ? 14 : 0)) {
          if (sim.shieldTicks > 0) {
            // 🛡️ 黄金法老护盾：无敌撞怪反伤击飞！
            if (e.flash <= 0) {
              const sDmg = e.isBoss ? 22 : e.elite ? 42 : e.hp + 10;
              damageEnemy(e, sDmg, -(dx / d) * 24, -(dy / d) * 24);
              playPegBounce(8, "orange");
            }
          } else if (sim.player.invuln <= 0) {
            sim.player.hp -= e.dmg;
            sim.player.invuln = 36;
            sim.shake = 10;
            playHit(false);
            addDmgFloat(sim.player.x, sim.player.y - 22, `-${e.dmg}`, "#ef4444", true);
            if (sim.player.hp <= 0) {
              sim.player.hp = 0;
              syncHud();
              finishSurvivors(false);
            }
          }
        }
      }
      sim.enemies = sim.enemies.filter((e) => !e.dead);

      // 敌方弹幕更新与受击/护盾消弹判定
      for (let i = sim.enemyBullets.length - 1; i >= 0; i--) {
        const eb = sim.enemyBullets[i];
        eb.x += eb.vx;
        eb.y += eb.vy;
        eb.life--;
        const d = Math.hypot(sim.player.x - eb.x, sim.player.y - eb.y);
        if (sim.shieldTicks > 0 && d < sim.player.r + eb.r + 16) {
          addParticles(eb.x, eb.y, "#fde047", 4);
          sim.enemyBullets.splice(i, 1);
          continue;
        }
        if (d < sim.player.r + eb.r - 2) {
          sim.enemyBullets.splice(i, 1);
          if (sim.player.invuln <= 0) {
            sim.player.hp -= eb.dmg;
            sim.player.invuln = 36;
            sim.shake = 9;
            playHit(false);
            addDmgFloat(sim.player.x, sim.player.y - 22, `-${eb.dmg}`, "#fb7185", true);
            if (sim.player.hp <= 0) {
              sim.player.hp = 0;
              syncHud();
              finishSurvivors(false);
            }
          }
          continue;
        }
        if (eb.life <= 0 || eb.x < -25 || eb.x > W + 25 || eb.y < -25 || eb.y > H + 25) {
          sim.enemyBullets.splice(i, 1);
        }
      }

      for (let i = sim.gems.length - 1; i >= 0; i--) {
        const g = sim.gems[i];
        const dx = sim.player.x - g.x;
        const dy = sim.player.y - g.y;
        const d = Math.hypot(dx, dy);
        if (sim.magnetAllTicks > 0 || d < sim.player.pickupR) {
          const pullSp = sim.magnetAllTicks > 0 ? 15.5 : 8.2;
          g.x += (dx / (d || 1)) * pullSp;
          g.y += (dy / (d || 1)) * pullSp;
        }
        if (d < sim.player.r + 12) {
          sim.xp += g.val;
          if (g.heal) {
            sim.player.hp = Math.min(sim.player.maxHp, sim.player.hp + 15);
            addDmgFloat(sim.player.x, sim.player.y - 24, "+15 HP", "#4ade80", true);
          }
          playScoreTick(sim.level % 12, false);
          sim.gems.splice(i, 1);
          if (sim.xp >= sim.xpNeed) {
            sim.xp -= sim.xpNeed;
            sim.level++;
            sim.xpNeed = Math.round(sim.xpNeed * 1.38 + 10);
            // Lv.4 / Lv.7 / Lv.10 自动免费补给 1 枚最缺的道具！
            if ([4, 7, 10].includes(sim.level) && !sim.milestones.has(`lv${sim.level}`)) {
              sim.milestones.add(`lv${sim.level}`);
              const pick = [...SURV_PROPS].sort((a, b) => (sim.props[a.id] || 0) - (sim.props[b.id] || 0))[0];
              sim.props[pick.id] = (sim.props[pick.id] || 0) + 1;
              renderSurvProps();
              ctx.toast(zh ? `🎁 升至 Lv.${sim.level} 奖励「${pick.icon} ${pick.zh} +1」！` : `🎁 Lv.${sim.level} Bonus: ${pick.icon} ${pick.en} +1!`);
            }
            openLevelUpModal();
            break;
          }
        }
      }

      for (let i = sim.explosions.length - 1; i >= 0; i--) {
        const ex = sim.explosions[i];
        ex.r += 7; ex.life = Math.max(0, 1 - ex.r / ex.maxR);
        if (ex.life <= 0) sim.explosions.splice(i, 1);
      }
      for (let i = sim.bolts.length - 1; i >= 0; i--) {
        sim.bolts[i].life -= 0.08;
        if (sim.bolts[i].life <= 0) sim.bolts.splice(i, 1);
      }
      for (let i = sim.particles.length - 1; i >= 0; i--) {
        const p = sim.particles[i];
        p.x += p.vx; p.y += p.vy; p.life -= 0.035;
        if (p.life <= 0) sim.particles.splice(i, 1);
      }
      for (let i = sim.floats.length - 1; i >= 0; i--) {
        const f = sim.floats[i];
        f.y -= 1.05; f.life -= 0.028;
        if (f.life <= 0) sim.floats.splice(i, 1);
      }

      syncHud();
    }

    // ================= 绘制 60fps 午夜展厅竞技场 =================
    c2d.save();
    if (sim.shake > 0.2) c2d.translate((Math.random() - 0.5) * sim.shake, (Math.random() - 0.5) * sim.shake);

    const stgDraw = getStageCfg(sim.stage);
    const bg = c2d.createRadialGradient(sim.player.x, sim.player.y, 24, W / 2, H / 2, Math.max(W, H) * 0.72);
    bg.addColorStop(0, stgDraw.bgInner);
    bg.addColorStop(1, stgDraw.bgOuter);
    c2d.fillStyle = bg;
    c2d.fillRect(0, 0, W, H);

    c2d.strokeStyle = "rgba(148, 163, 184, 0.06)";
    c2d.lineWidth = 1;
    for (let x = 0; x < W; x += 46) { c2d.beginPath(); c2d.moveTo(x, 0); c2d.lineTo(x, H); c2d.stroke(); }
    for (let y = 0; y < H; y += 46) { c2d.beginPath(); c2d.moveTo(0, y); c2d.lineTo(W, y); c2d.stroke(); }

    // 手电筒扇形光束
    c2d.save();
    const beamGrad = c2d.createRadialGradient(sim.player.x, sim.player.y, 10, sim.player.x, sim.player.y, 175);
    beamGrad.addColorStop(0, "rgba(253, 224, 71, 0.16)");
    beamGrad.addColorStop(1, "rgba(253, 224, 71, 0)");
    c2d.fillStyle = beamGrad;
    c2d.beginPath();
    c2d.moveTo(sim.player.x, sim.player.y);
    c2d.arc(sim.player.x, sim.player.y, 175, sim.player.facing - 0.42, sim.player.facing + 0.42);
    c2d.closePath();
    c2d.fill();
    c2d.restore();

    // 淡蓝磁吸圈
    c2d.save();
    c2d.strokeStyle = "rgba(56, 189, 248, 0.13)";
    c2d.setLineDash([4, 6]);
    c2d.lineWidth = 1.2;
    c2d.beginPath();
    c2d.arc(sim.player.x, sim.player.y, sim.player.pickupR, 0, Math.PI * 2);
    c2d.stroke();
    c2d.restore();

    // 菱形经验钻石
    for (const g of sim.gems) {
      c2d.save();
      c2d.translate(g.x, g.y);
      if (g.heal) {
        c2d.shadowColor = "#4ade80";
        c2d.shadowBlur = 10;
        c2d.fillStyle = "#4ade80";
        c2d.beginPath();
        c2d.arc(0, 0, 6.5, 0, Math.PI * 2);
        c2d.fill();
        c2d.fillStyle = "#042f14";
        c2d.fillRect(-1.2, -3.6, 2.4, 7.2);
        c2d.fillRect(-3.6, -1.2, 7.2, 2.4);
      } else {
        const s = g.val >= 10 ? 7 : 5;
        c2d.shadowColor = g.color;
        c2d.shadowBlur = 8;
        c2d.fillStyle = g.color;
        c2d.beginPath();
        c2d.moveTo(0, -s);
        c2d.lineTo(s * 0.72, 0);
        c2d.lineTo(0, s);
        c2d.lineTo(-s * 0.72, 0);
        c2d.closePath();
        c2d.fill();
        c2d.strokeStyle = "rgba(255,255,255,0.75)";
        c2d.lineWidth = 1;
        c2d.stroke();
      }
      c2d.restore();
    }

    for (const ex of sim.explosions) {
      c2d.save();
      c2d.globalAlpha = ex.life * 0.72;
      c2d.strokeStyle = ex.color;
      c2d.lineWidth = 4.5;
      c2d.beginPath();
      c2d.arc(ex.x, ex.y, ex.r, 0, Math.PI * 2);
      c2d.stroke();
      c2d.restore();
    }
    for (const bt of sim.bolts) {
      c2d.save();
      c2d.globalAlpha = bt.life;
      c2d.shadowColor = "#fde047";
      c2d.shadowBlur = 14;
      c2d.strokeStyle = "#fef08a";
      c2d.lineWidth = 3.5;
      c2d.beginPath();
      c2d.moveTo(bt.x + (Math.random() - 0.5) * 18, 0);
      c2d.lineTo(bt.x + (Math.random() - 0.5) * 16, bt.y * 0.48);
      c2d.lineTo(bt.x, bt.y);
      c2d.stroke();
      c2d.restore();
    }

    // 冲锋怪 & BOSS 红线预警轨道（让玩家清晰预判侧滑躲避！）
    for (const e of sim.enemies) {
      if (e.chargeWarn > 0) {
        c2d.save();
        const len = e.isBoss ? 260 : 175;
        const mag = Math.hypot(e.chargeVx, e.chargeVy) || 1;
        const tx = e.x + (e.chargeVx / mag) * len;
        const ty = e.y + (e.chargeVy / mag) * len;
        c2d.strokeStyle = `rgba(244, 63, 94, ${0.45 + 0.45 * Math.sin(sim.elapsed * 28)})`;
        c2d.lineWidth = e.isBoss ? 5 : 3;
        c2d.setLineDash([8, 6]);
        c2d.beginPath();
        c2d.moveTo(e.x, e.y);
        c2d.lineTo(tx, ty);
        c2d.stroke();
        c2d.restore();
      }
    }

    // 2.5D 真实大都会文物怪
    for (const e of sim.enemies) {
      c2d.save();
      c2d.fillStyle = "rgba(0, 0, 0, 0.45)";
      c2d.beginPath();
      c2d.ellipse(e.x, e.y + e.r * 0.85, e.r * 0.85, e.r * 0.34, 0, 0, Math.PI * 2);
      c2d.fill();

      if (e.isBoss) {
        c2d.save();
        c2d.translate(e.x, e.y);
        c2d.rotate(sim.elapsed * 1.4);
        c2d.strokeStyle = "rgba(253, 224, 71, 0.65)";
        c2d.lineWidth = 2.5;
        c2d.setLineDash([10, 6]);
        c2d.beginPath();
        c2d.arc(0, 0, e.r + 11, 0, Math.PI * 2);
        c2d.stroke();
        c2d.restore();
      } else if (e.elite) {
        c2d.shadowColor = "#e879f9";
        c2d.shadowBlur = 14;
      }

      c2d.beginPath();
      c2d.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      c2d.fillStyle = e.flash > 0 ? "#ffffff" : e.fill;
      c2d.fill();

      const artObj = artImgs[e.artIdx % Math.max(1, artImgs.length)];
      if (e.flash <= 0 && artObj?.img?.complete && artObj.img.naturalWidth > 0) {
        c2d.save();
        c2d.beginPath();
        c2d.arc(e.x, e.y, Math.max(2, e.r - 2.6), 0, Math.PI * 2);
        c2d.clip();
        c2d.drawImage(artObj.img, e.x - e.r + 2, e.y - e.r + 2, (e.r - 2) * 2, (e.r - 2) * 2);
        c2d.fillStyle = e.isBoss ? "rgba(245, 158, 11, 0.16)" : e.elite ? "rgba(168, 85, 247, 0.24)" : "rgba(15, 23, 42, 0.18)";
        c2d.fillRect(e.x - e.r, e.y - e.r, e.r * 2, e.r * 2);
        c2d.restore();
      } else if (e.flash <= 0) {
        c2d.font = `${e.isBoss ? 26 : 15}px system-ui, sans-serif`;
        c2d.textAlign = "center";
        c2d.textBaseline = "middle";
        c2d.fillText(e.icon, e.x, e.y + 1);
      }

      c2d.lineWidth = e.isBoss ? 3.5 : e.elite ? 2.8 : 2;
      c2d.strokeStyle = e.flash > 0 ? "#ffffff" : e.ring;
      c2d.beginPath();
      c2d.arc(e.x, e.y, e.r - 0.5, 0, Math.PI * 2);
      c2d.stroke();

      if (e.isBoss) {
        c2d.font = "18px system-ui, sans-serif";
        c2d.textAlign = "center";
        c2d.textBaseline = "middle";
        c2d.fillText("👑", e.x, e.y - e.r - 8);
      }

      if (!e.isBoss && e.hp < e.maxHp) {
        const bw = e.r * 1.9;
        const bx = e.x - bw / 2;
        const by = e.y - e.r - 7;
        c2d.fillStyle = "rgba(0,0,0,0.7)";
        c2d.fillRect(bx, by, bw, 3.5);
        c2d.fillStyle = e.elite ? "#e879f9" : "#ef4444";
        c2d.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), 3.5);
      }
      c2d.restore();
    }

    // 旋转护盾
    const shLv = sim.weapons.orbit_shield || 0;
    if (shLv > 0) {
      const cnt = shLv;
      const orbR = 56 + shLv * 4.5;
      c2d.save();
      c2d.strokeStyle = "rgba(245, 197, 66, 0.16)";
      c2d.lineWidth = 2;
      c2d.beginPath();
      c2d.arc(sim.player.x, sim.player.y, orbR, 0, Math.PI * 2);
      c2d.stroke();
      for (let i = 0; i < cnt; i++) {
        const a = sim.orbitAngle + (Math.PI * 2 * i) / cnt;
        const sx = sim.player.x + Math.cos(a) * orbR;
        const sy = sim.player.y + Math.sin(a) * orbR;
        c2d.strokeStyle = "rgba(253, 224, 71, 0.55)";
        c2d.lineWidth = 4;
        c2d.beginPath();
        c2d.arc(sim.player.x, sim.player.y, orbR, a - 0.35, a);
        c2d.stroke();

        c2d.shadowColor = "#f59e0b";
        c2d.shadowBlur = 10;
        c2d.fillStyle = "#1e293b";
        c2d.beginPath();
        c2d.arc(sx, sy, 11.5, 0, Math.PI * 2);
        c2d.fill();
        c2d.lineWidth = 2;
        c2d.strokeStyle = "#fde047";
        c2d.stroke();
        c2d.shadowBlur = 0;
        c2d.font = "13px system-ui, sans-serif";
        c2d.textAlign = "center";
        c2d.textBaseline = "middle";
        c2d.fillText("🛡️", sx, sy + 1);
      }
      c2d.restore();
    }

    // 飞剑剑气
    for (const b of sim.bullets) {
      c2d.save();
      c2d.translate(b.x, b.y);
      c2d.rotate(Math.atan2(b.vy, b.vx));
      c2d.shadowColor = "#38bdf8";
      c2d.shadowBlur = 10;
      const bgGrad = c2d.createLinearGradient(-14, 0, 12, 0);
      bgGrad.addColorStop(0, "rgba(56, 189, 248, 0)");
      bgGrad.addColorStop(0.6, "#38bdf8");
      bgGrad.addColorStop(1, "#ffffff");
      c2d.fillStyle = bgGrad;
      c2d.beginPath();
      c2d.roundRect(-14, -2.6, 26, 5.2, 3);
      c2d.fill();
      c2d.restore();
    }

    // 敌方高辨识度猩红/紫金弹幕
    for (const eb of sim.enemyBullets) {
      c2d.save();
      c2d.shadowColor = eb.color;
      c2d.shadowBlur = 12;
      c2d.fillStyle = eb.color;
      c2d.beginPath();
      c2d.arc(eb.x, eb.y, eb.r, 0, Math.PI * 2);
      c2d.fill();
      c2d.fillStyle = "#ffffff";
      c2d.beginPath();
      c2d.arc(eb.x, eb.y, eb.r * 0.45, 0, Math.PI * 2);
      c2d.fill();
      c2d.restore();
    }

    // 主角与脚下迷你血条
    c2d.save();
    c2d.fillStyle = "rgba(0,0,0,0.45)";
    c2d.beginPath();
    c2d.ellipse(sim.player.x, sim.player.y + sim.player.r * 0.85, 13, 5, 0, 0, Math.PI * 2);
    c2d.fill();

    if (sim.shieldTicks > 0) {
      c2d.save();
      c2d.strokeStyle = "#fde047";
      c2d.shadowColor = "#f59e0b";
      c2d.shadowBlur = 18;
      c2d.lineWidth = 3.5;
      c2d.beginPath();
      c2d.arc(sim.player.x, sim.player.y, sim.player.r + 14 + Math.sin(sim.elapsed * 14) * 2, 0, Math.PI * 2);
      c2d.stroke();
      c2d.fillStyle = "rgba(253, 224, 71, 0.14)";
      c2d.fill();
      c2d.restore();
    }

    if (sim.player.invuln > 0 && sim.shieldTicks <= 0 && Math.floor(sim.player.invuln / 3) % 2 === 0) c2d.globalAlpha = 0.5;
    c2d.shadowColor = "#38bdf8";
    c2d.shadowBlur = 16;
    const pg = c2d.createRadialGradient(sim.player.x - 3, sim.player.y - 3, 2, sim.player.x, sim.player.y, sim.player.r);
    pg.addColorStop(0, "#60a5fa");
    pg.addColorStop(1, "#1d4ed8");
    c2d.fillStyle = pg;
    c2d.beginPath();
    c2d.arc(sim.player.x, sim.player.y, sim.player.r, 0, Math.PI * 2);
    c2d.fill();
    c2d.lineWidth = 2.5;
    c2d.strokeStyle = "#fde047";
    c2d.stroke();
    c2d.shadowBlur = 0;
    c2d.font = "14px system-ui, sans-serif";
    c2d.textAlign = "center";
    c2d.textBaseline = "middle";
    c2d.fillText("🔦", sim.player.x, sim.player.y + 1);

    const pHpW = 32;
    const pHpX = sim.player.x - pHpW / 2;
    const pHpY = sim.player.y + sim.player.r + 7;
    c2d.globalAlpha = 0.92;
    c2d.fillStyle = "rgba(0,0,0,0.75)";
    c2d.fillRect(pHpX, pHpY, pHpW, 4);
    const hpPct = Math.max(0, sim.player.hp / sim.player.maxHp);
    c2d.fillStyle = hpPct > 0.45 ? "#4ade80" : hpPct > 0.2 ? "#facc15" : "#ef4444";
    c2d.fillRect(pHpX, pHpY, pHpW * hpPct, 4);
    c2d.restore();

    for (const p of sim.particles) {
      c2d.globalAlpha = Math.max(0, p.life);
      c2d.fillStyle = p.color;
      c2d.beginPath();
      c2d.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      c2d.fill();
    }
    c2d.globalAlpha = 1;

    for (const f of sim.floats) {
      c2d.save();
      c2d.globalAlpha = Math.min(1, f.life * 1.4);
      c2d.font = `900 ${f.big ? 15 : 12.5}px system-ui, sans-serif`;
      c2d.textAlign = "center";
      c2d.textBaseline = "middle";
      c2d.strokeStyle = "rgba(5, 8, 18, 0.92)";
      c2d.lineWidth = 3.2;
      c2d.strokeText(f.txt, f.x, f.y);
      c2d.fillStyle = f.color;
      c2d.fillText(f.txt, f.x, f.y);
      c2d.restore();
    }

    // 自适应宽度 BOSS 大血条
    if (sim.boss && !sim.boss.dead) {
      c2d.save();
      const bw = Math.min(400, W - 40);
      const bh = 22;
      const bx = W / 2 - bw / 2;
      const by = 14;
      c2d.fillStyle = "rgba(8, 12, 24, 0.88)";
      c2d.beginPath();
      c2d.roundRect(bx - 6, by - 4, bw + 12, bh + 8, 10);
      c2d.fill();
      c2d.fillStyle = "#1f1215";
      c2d.beginPath();
      c2d.roundRect(bx, by, bw, bh, 7);
      c2d.fill();
      const fillW = Math.max(0, bw * (sim.boss.hp / sim.boss.maxHp));
      if (fillW > 0) {
        const bGrad = c2d.createLinearGradient(bx, by, bx + bw, by);
        bGrad.addColorStop(0, "#dc2626");
        bGrad.addColorStop(1, "#f97316");
        c2d.fillStyle = bGrad;
        c2d.beginPath();
        c2d.roundRect(bx, by, fillW, bh, 7);
        c2d.fill();
      }
      c2d.strokeStyle = "#fde047";
      c2d.lineWidth = 2;
      c2d.beginPath();
      c2d.roundRect(bx, by, bw, bh, 7);
      c2d.stroke();

      c2d.font = "900 11.5px system-ui, sans-serif";
      c2d.textAlign = "center";
      c2d.textBaseline = "middle";
      c2d.strokeStyle = "rgba(0,0,0,0.85)";
      c2d.lineWidth = 3;
      const bossLbl = `${sim.boss.icon || "👑"} ${zh ? (sim.boss.bossNameZh || "黄金法老王 BOSS") : (sim.boss.bossNameEn || "PHARAOH BOSS")}${sim.boss.enraged ? (zh ? " [狂暴]" : " [ENRAGED]") : ""}  ${Math.ceil(sim.boss.hp)}/${sim.boss.maxHp}`;
      c2d.strokeText(bossLbl, W / 2, by + bh / 2);
      c2d.fillStyle = "#ffffff";
      c2d.fillText(bossLbl, W / 2, by + bh / 2);
      c2d.restore();
    } else if (sim.started && !sim.ended) {
      // 未出 BOSS 时在顶部显示「当前展厅 + 距 BOSS 降临倒计时」紧凑条
      const leftSec = Math.max(0, Math.ceil(stgDraw.bossSec - sim.stageElapsed));
      c2d.save();
      const pillW = Math.min(260, W - 40);
      const px = W / 2 - pillW / 2;
      c2d.fillStyle = "rgba(8, 12, 24, 0.72)";
      c2d.strokeStyle = "rgba(245, 197, 66, 0.35)";
      c2d.lineWidth = 1.2;
      c2d.beginPath();
      c2d.roundRect(px, 10, pillW, 22, 11);
      c2d.fill();
      c2d.stroke();
      c2d.font = "800 11px system-ui, sans-serif";
      c2d.textAlign = "center";
      c2d.textBaseline = "middle";
      c2d.fillStyle = leftSec <= 10 ? "#fb7185" : "#fde68a";
      c2d.fillText(
        zh ? `${stgDraw.icon} ${stgDraw.zh} · BOSS 倒计时 ${leftSec}s` : `${stgDraw.icon} ${stgDraw.en} · BOSS in ${leftSec}s`,
        W / 2,
        21
      );
      c2d.restore();
    }

    // 展厅切换 / 文物暴动 / BOSS 降临大横幅
    if (sim.bannerTicks > 0 && sim.bannerText) {
      c2d.save();
      c2d.globalAlpha = Math.min(1, sim.bannerTicks / 30);
      const bW = Math.min(380, W - 32);
      const bX = W / 2 - bW / 2;
      const bY = H * 0.22;
      c2d.fillStyle = "rgba(15, 23, 42, 0.9)";
      c2d.strokeStyle = stgDraw.accent;
      c2d.lineWidth = 2;
      c2d.beginPath();
      c2d.roundRect(bX, bY, bW, 36, 12);
      c2d.fill();
      c2d.stroke();
      c2d.font = "900 14px system-ui, sans-serif";
      c2d.textAlign = "center";
      c2d.textBaseline = "middle";
      c2d.fillStyle = "#fde047";
      c2d.fillText(sim.bannerText, W / 2, bY + 18);
      c2d.restore();
    }

    // 移动端虚拟拇指摇杆
    if (joy.active) {
      const jdx = joy.cx - joy.ox;
      const jdy = joy.cy - joy.oy;
      const jd = Math.hypot(jdx, jdy);
      const cl = Math.min(joy.maxR, jd);
      const kx = jd > 0 ? joy.ox + (jdx / jd) * cl : joy.ox;
      const ky = jd > 0 ? joy.oy + (jdy / jd) * cl : joy.oy;
      c2d.save();
      c2d.fillStyle = "rgba(56, 189, 248, 0.14)";
      c2d.strokeStyle = "rgba(245, 197, 66, 0.55)";
      c2d.lineWidth = 2;
      c2d.beginPath();
      c2d.arc(joy.ox, joy.oy, joy.maxR, 0, Math.PI * 2);
      c2d.fill();
      c2d.stroke();
      c2d.fillStyle = "rgba(253, 224, 71, 0.72)";
      c2d.beginPath();
      c2d.arc(kx, ky, 18, 0, Math.PI * 2);
      c2d.fill();
      c2d.restore();
    }

    if (sim.flashOverlay > 0.02) {
      c2d.fillStyle = `rgba(254, 249, 195, ${sim.flashOverlay * 0.65})`;
      c2d.fillRect(0, 0, W, H);
    }

    c2d.restore();
    requestAnimationFrame(step);
  };

  requestAnimationFrame(step);
}
