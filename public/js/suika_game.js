// V2.8 🍉 《大都会合成大西瓜（Curio Suika）》60fps 刚体物理引擎 + 6 大战术道具 + 双 11 阶镇馆双星大爆裂 + 断点续玩
// 道具系统：🎯精准拆弹锤 / 🧹文物吸尘器 / 🌈万能彩虹球 / 🔀乾坤大挪移 / 🧲黄金同阶磁铁 / 📦强力晃箱
// 局内成长：开局全赠送 + 合出 8/9/10/11 阶及 4 连爆自动免费充能 + 支持修复金粉补货（单局限 3 次防刷榜）
import { apiPost } from "./api.js";
import { clearArcadeCheckpoint, loadArcadeCheckpoint, saveArcadeCheckpoint } from "./arcade_save.js";
import { openArcadePosterModal } from "./arcade_share.js";
import { playFeverFanfare, playPegBounce, playPegLaunch, playPegPowerup } from "./duel_sfx.js";
import { esc } from "./i18n.js";

const W = 460;
const H = 580;
const WALL = 18;
const FLOOR_Y = H - 18;
const DANGER_Y = 104;
const DROP_Y = 56;
const GRAVITY = 0.42;
const SUBSTEPS = 6;
const RAINBOW_R = 24;
const MAX_DUST_BUYS = 3;

const SUIKA_TIERS = [
  { tier: 0, r: 16, score: 2, color: "#94a3b8", ring: "#e2e8f0", name_zh: "1阶·袖珍印章", name_en: "T1·Seal" },
  { tier: 1, r: 21, score: 6, color: "#38bdf8", ring: "#bae6fd", name_zh: "2阶·古玉佩", name_en: "T2·Jade" },
  { tier: 2, r: 27, score: 12, color: "#4ade80", ring: "#bbf7d0", name_zh: "3阶·陶酒杯", name_en: "T3·Cup" },
  { tier: 3, r: 33, score: 24, color: "#facc15", ring: "#fef08a", name_zh: "4阶·埃及猫神", name_en: "T4·Cat" },
  { tier: 4, r: 40, score: 45, color: "#fb923c", ring: "#fed7aa", name_zh: "5阶·武士头盔", name_en: "T5·Helm" },
  { tier: 5, r: 48, score: 80, color: "#f87171", ring: "#fecaca", name_zh: "6阶·青铜古鼎", name_en: "T6·Tripod" },
  { tier: 6, r: 56, score: 140, color: "#c084fc", ring: "#e9d5ff", name_zh: "7阶·青花大瓶", name_en: "T7·Vase" },
  { tier: 7, r: 65, score: 240, color: "#ec4899", ring: "#fbcfe8", name_zh: "8阶·传世油画", name_en: "T8·Canvas" },
  { tier: 8, r: 75, score: 420, color: "#2dd4bf", ring: "#99f6e4", name_zh: "9阶·骑士全身甲", name_en: "T9·Armor" },
  { tier: 9, r: 87, score: 750, color: "#f59e0b", ring: "#fde68a", name_zh: "10阶·法老石棺", name_en: "T10·Relic" },
  { tier: 10, r: 100, score: 1500, color: "#fde047", ring: "#ffffff", name_zh: "11阶·镇馆大西瓜UR!", name_en: "T11·GRAND UR!" },
];

const PROP_DEFS = [
  { id: "hammer", icon: "🎯", cost: 20, zh: "精准拆弹锤", en: "Target Hammer", tip_zh: "点选敲碎任意 1 颗 1~10 阶卡位球", tip_en: "Tap any T1-T10 orb to shatter" },
  { id: "vacuum", icon: "🧹", cost: 25, zh: "文物吸尘器", en: "Mini Vacuum", tip_zh: "一键吸光场上全部 1~3 阶底层杂鱼", tip_en: "Clear all T1-T3 small orbs" },
  { id: "rainbow", icon: "🌈", cost: 30, zh: "万能彩虹球", en: "Rainbow Orb", tip_zh: "下颗球变百搭，碰谁直接升 +1 阶", tip_en: "Wildcard orb evolves first hit +1" },
  { id: "swap", icon: "🔀", cost: 25, zh: "乾坤大挪移", en: "Swap Orbs", tip_zh: "点选场上任意 2 颗球瞬间互换位置", tip_en: "Tap 2 orbs to swap positions" },
  { id: "magnet", icon: "🧲", cost: 35, zh: "同阶磁铁", en: "Pair Magnet", tip_zh: "隔空吸合两颗同阶球强制合体升级", tip_en: "Fuse a matching pair remotely" },
  { id: "shake", icon: "📦", cost: 15, zh: "强力晃箱", en: "Crate Shake", tip_zh: "剧烈颠簸货箱 + 短暂同阶微引力", tip_en: "Shake box + brief pair pull" },
];

let loopSeq = 0;

function pickDropTier() {
  const r = Math.random();
  if (r < 0.32) return 0;
  if (r < 0.62) return 1;
  if (r < 0.84) return 2;
  if (r < 0.95) return 3;
  return 4;
}

export async function mountSuikaGame(root, ctx, arcadeState, forceNew = false) {
  const zh = ctx.lang === "zh";
  const mySeq = ++loopSeq;
  const uid = ctx.profile?.id || "";

  if (forceNew) clearArcadeCheckpoint(uid, "suika");
  const saved = !forceNew ? loadArcadeCheckpoint(uid, "suika") : null;

  let runToken = saved?.runToken || "";
  let artifacts = saved?.artifacts || [];
  let stats = saved?.stats || arcadeState.stats || ctx.profile?.entitlements?.arcade || {};
  const resumed = Boolean(saved && runToken && Array.isArray(saved.balls));

  if (!resumed) {
    root.innerHTML = `<div class="panel" style="text-align:center;padding:28px;color:var(--muted)">🍉 ${zh ? "正在装载 11 阶大都会文物合成箱…" : "Preparing 11-Tier Curio Suika Box…"}</div>`;
    const startRes = await apiPost("/api/v1/arcade", { action: "start", game: "suika" });
    if (mySeq !== loopSeq || !document.body.contains(root)) return;
    if (!startRes.ok) {
      root.innerHTML = `<div class="panel" style="color:#fca5a5">${esc(startRes.data.error || "Start failed")}</div>`;
      return;
    }
    runToken = startRes.data.run_token;
    artifacts = startRes.data.artifacts || [];
    stats = startRes.data.stats || arcadeState.stats || {};
  }

  // 预加载 11 阶大都会文物缩略图
  const imgs = SUIKA_TIERS.map((_, i) => {
    const a = artifacts[i] || artifacts[i % Math.max(1, artifacts.length)];
    const img = new Image();
    img.crossOrigin = "anonymous";
    if (a) img.src = a.img_url || `/api/img/${a.iid}`;
    return { img, art: a || null };
  });

  root.innerHTML = `
    <div class="arc-game-layout suika-layout">
      <div class="arc-canvas-col">
        <div class="arc-hud-row">
          <div class="pg-hud-pill gold"><span>⭐ ${zh ? "得分" : "Score"}</span><strong id="skScore">0</strong></div>
          <div class="pg-hud-pill purple"><span>🏆 ${zh ? "纪录" : "Best"}</span><strong>${(stats.best_suika || 0).toLocaleString()}</strong></div>
          <div class="pg-hud-pill orange"><span>🔥 ${zh ? "最高阶" : "Max"}</span><strong id="skMaxTier">1阶</strong></div>
        </div>
        <div class="sk-tool-banner" id="skToolBanner" style="display:none"></div>
        <div class="suika-canvas-wrap" id="skCanvasWrap">
          <canvas id="skCanvas" width="${W}" height="${H}"></canvas>
          <div class="pg-overlay" id="skOverlay" style="display:none"></div>
        </div>
      </div>

      <div class="arc-side-col">
        <div class="panel" style="padding:12px;margin-bottom:10px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;flex-wrap:wrap">
            <span style="font-size:12px;font-weight:900;color:var(--gold)">🧰 ${zh ? "策展战术道具箱" : "Tactical Props"}</span>
            <span class="badge" id="skNextName" style="background:rgba(56,189,248,.2);color:#bae6fd">-</span>
          </div>
          <div class="sk-prop-grid" id="skPropGrid"></div>
          <div class="sk-prop-meta" id="skPropMeta"></div>
          <button class="btn sec sm" id="btnSkRestart" style="width:100%;margin-top:8px">🔄 ${zh ? "重新开一局" : "Restart"}</button>
        </div>

        <div class="panel" style="padding:12px;margin-bottom:10px">
          <div style="font-size:12px;font-weight:900;color:var(--gold);margin-bottom:6px">🎯 ${zh ? "奖励目标与道具充能" : "Rewards & Auto-Recharge"}</div>
          <div style="font-size:11.5px;color:#cbd5e1;line-height:1.58">
            • ${zh ? "合出 <strong>8/9/10/11 阶</strong> 或 <strong>4 连爆</strong>：局内免费自动充能道具！" : "Tier 8/9/10/11 or 4× Combo auto-recharges props!"}<br>
            • ${zh ? "<strong>双 11 阶相撞</strong>：触发 <strong>🌟 镇馆双星大爆裂 (+5,000 分 + 清空巨球 + 送双道具)</strong>！" : "Two T11 orbs colliding trigger +5,000 Twin-Star Supernova!"}<br>
            • ${zh ? `满 1,500 分每日送 <strong>+1 木箱</strong> ${stats.daily_crate_claimed ? "✅" : ""} · 合 9 阶/4,500 分每周送 <strong>+1 红木箱</strong> ${stats.weekly_mah_claimed ? "✅" : ""}` : `1,500+ Daily Crate · T9/4,500 Weekly Mahogany`}
          </div>
        </div>

        <div class="panel" style="padding:12px">
          <div style="font-size:12px;font-weight:900;color:var(--gold);margin-bottom:8px">🍉 ${zh ? "11 阶文物进化链（同阶相碰升级 · 双 11 阶核爆！）" : "11-Tier Artifact Evolution Chain"}</div>
          <div class="suika-chain" id="skChain">
            ${SUIKA_TIERS.map((t, i) => {
              const a = imgs[i]?.art;
              return `
                <div class="suika-chain-item" data-sk-chain="${i}">
                  <span class="suika-dot" style="background:${t.color};border-color:${t.ring}">${i + 1}</span>
                  <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px">
                    ${esc(zh ? t.name_zh : t.name_en)}${a ? ` · ${esc(a.short_title)}` : ""}
                  </span>
                </div>`;
            }).join("")}
          </div>
        </div>
      </div>
    </div>
  `;

  const canvas = root.querySelector("#skCanvas");
  const canvasWrap = root.querySelector("#skCanvasWrap");
  const toolBannerEl = root.querySelector("#skToolBanner");
  const propGridEl = root.querySelector("#skPropGrid");
  const propMetaEl = root.querySelector("#skPropMeta");
  const c2d = canvas.getContext("2d");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  c2d.setTransform(dpr, 0, 0, dpr, 0, 0);

  const savedProps = saved?.props || {};
  const initProps = resumed
    ? {
        hammer: Number.isFinite(Number(savedProps.hammer)) ? Math.max(0, Number(savedProps.hammer)) : Math.max(0, Number(saved.hammersLeft ?? 1)),
        vacuum: Number.isFinite(Number(savedProps.vacuum)) ? Math.max(0, Number(savedProps.vacuum)) : 1,
        rainbow: Number.isFinite(Number(savedProps.rainbow)) ? Math.max(0, Number(savedProps.rainbow)) : 1,
        swap: Number.isFinite(Number(savedProps.swap)) ? Math.max(0, Number(savedProps.swap)) : 1,
        magnet: Number.isFinite(Number(savedProps.magnet)) ? Math.max(0, Number(savedProps.magnet)) : 1,
        shake: Number.isFinite(Number(savedProps.shake)) ? Math.max(0, Number(savedProps.shake)) : Math.max(0, Number(saved.shakesLeft ?? 1)),
      }
    : { hammer: 1, vacuum: 1, rainbow: 1, swap: 1, magnet: 1, shake: 1 };

  const sim = {
    startedAt: Date.now(),
    balls: resumed
      ? saved.balls.map((b, idx) => {
          const isRb = Boolean(b.isRainbow);
          const t = Math.min(SUIKA_TIERS.length - 1, Math.max(0, Number(b.tier) || 0));
          return {
            id: Number(b.id) || idx + 1,
            tier: t,
            r: isRb ? RAINBOW_R : SUIKA_TIERS[t].r,
            x: Number(b.x) || W / 2,
            y: Number(b.y) || FLOOR_Y - 30,
            vx: 0,
            vy: 0,
            age: 60,
            scale: 1,
            merged: false,
            isRainbow: isRb,
          };
        })
      : [],
    particles: [],
    floats: [],
    rings: [],
    beams: [],
    nextId: resumed ? Math.max(100, Number(saved.nextId) || 100) : 1,
    aimX: W / 2,
    curTier: resumed ? Math.min(4, Math.max(0, Number(saved.curTier) || 0)) : pickDropTier(),
    nextTier: resumed ? Math.min(4, Math.max(0, Number(saved.nextTier) || 0)) : pickDropTier(),
    curIsRainbow: resumed ? Boolean(saved.curIsRainbow) : false,
    dropCd: 0,
    score: resumed ? (Number(saved.score) || 0) : 0,
    maxTier: resumed ? (Number(saved.maxTier) || 0) : 0,
    combo: 0,
    comboTimer: 0,
    props: initProps,
    dustBuysUsed: resumed ? Math.max(0, Number(saved.dustBuysUsed) || 0) : 0,
    buyingProp: false,
    milestones: new Set(resumed && Array.isArray(saved.milestones) ? saved.milestones : []),
    comboCharges: resumed ? Math.max(0, Number(saved.comboCharges) || 0) : 0,
    twin11Count: resumed ? Math.max(0, Number(saved.twin11Count) || 0) : 0,
    activeTool: null, // null | "hammer" | "swap" | "magnet"
    swapFirstId: null,
    hoverBallId: null,
    shakeVisual: 0,
    shakeAttractTicks: 0,
    dangerTime: 0,
    gameOver: false,
    settled: false,
    frameTick: 0,
  };

  const scoreEl = root.querySelector("#skScore");
  const maxEl = root.querySelector("#skMaxTier");
  const nextNameEl = root.querySelector("#skNextName");

  const saveCp = () => {
    if (sim.gameOver || sim.settled) return;
    if (!sim.balls.length && sim.score <= 0 && !sim.curIsRainbow) return;
    saveArcadeCheckpoint(uid, "suika", {
      runToken,
      artifacts,
      stats,
      score: sim.score,
      maxTier: sim.maxTier,
      curTier: sim.curTier,
      nextTier: sim.nextTier,
      curIsRainbow: sim.curIsRainbow,
      nextId: sim.nextId,
      props: { ...sim.props },
      dustBuysUsed: sim.dustBuysUsed,
      milestones: [...sim.milestones],
      comboCharges: sim.comboCharges,
      twin11Count: sim.twin11Count,
      balls: sim.balls.filter((b) => !b.merged).map((b) => ({
        id: b.id,
        tier: b.tier,
        isRainbow: Boolean(b.isRainbow),
        x: Math.round(b.x * 10) / 10,
        y: Math.round(b.y * 10) / 10,
      })),
    });
  };
  const onPageHide = () => saveCp();
  window.addEventListener("beforeunload", onPageHide);
  window.addEventListener("cc-arcade-flush", onPageHide);

  const onKeyDown = (e) => {
    if (e.key === "Escape" && sim.activeTool) {
      cancelToolMode();
    }
  };
  window.addEventListener("keydown", onKeyDown);

  const cleanupListeners = () => {
    window.removeEventListener("beforeunload", onPageHide);
    window.removeEventListener("cc-arcade-flush", onPageHide);
    window.removeEventListener("keydown", onKeyDown);
  };

  if (resumed && (sim.balls.length > 0 || sim.score > 0)) {
    ctx.toast(zh ? `🍉 已续玩上次大西瓜进度（当前 ${sim.score.toLocaleString()} 分）` : `🍉 Resumed Suika run (${sim.score.toLocaleString()} pts)`);
  }

  const spawnBurst = (x, y, color, count = 16) => {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 4.8;
      sim.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 1,
        life: 1,
        decay: 0.022 + Math.random() * 0.02,
        size: 3 + Math.random() * 3.8,
        color,
      });
    }
  };

  const addFloat = (x, y, txt, color = "#fde047", size = 16) => {
    sim.floats.push({ x: Math.max(66, Math.min(W - 66, x)), y, txt, color, size, life: 1 });
  };

  const syncHud = () => {
    if (scoreEl) scoreEl.textContent = sim.score.toLocaleString();
    if (maxEl) maxEl.textContent = zh ? `${sim.maxTier + 1}阶` : `T${sim.maxTier + 1}`;
    const nt = SUIKA_TIERS[sim.nextTier];
    if (nextNameEl && nt) {
      nextNameEl.textContent = sim.curIsRainbow
        ? (zh ? "🌈 当前:万能彩虹球" : "🌈 NOW: RAINBOW")
        : (zh ? `下颗: ${nt.name_zh}` : `Next: ${nt.name_en}`);
    }
    root.querySelectorAll("[data-sk-chain]").forEach((el) => {
      const idx = Number(el.dataset.skChain);
      el.classList.toggle("unlocked", idx <= sim.maxTier);
    });
    window.dispatchEvent(new CustomEvent("cc-arcade-score", {
      detail: {
        game: "suika",
        value: sim.score,
        subLine: zh ? `最高合成：${SUIKA_TIERS[sim.maxTier].name_zh}${sim.twin11Count ? ` · 🌟 双星核爆 ×${sim.twin11Count}` : ""}` : `Max Tier: ${SUIKA_TIERS[sim.maxTier].name_en}`,
        highlightTag: sim.maxTier >= 10 ? (zh ? "👑 合成 11 阶镇馆大西瓜 UR！" : "👑 GRAND T11 UR!") : (sim.maxTier >= 8 ? (zh ? `🔥 合出 ${sim.maxTier + 1} 阶稀世藏品！` : `🔥 Tier ${sim.maxTier + 1} Reached!`) : ""),
        artifact: imgs[sim.maxTier]?.art || artifacts[0] || null,
      },
    }));
  };

  const cancelToolMode = () => {
    sim.activeTool = null;
    sim.swapFirstId = null;
    sim.hoverBallId = null;
    renderToolBanner();
    renderProps();
  };

  const findHighestSamePair = () => {
    const byTier = new Map();
    for (const b of sim.balls) {
      if (b.merged || b.isRainbow) continue;
      if (!byTier.has(b.tier)) byTier.set(b.tier, []);
      byTier.get(b.tier).push(b);
    }
    let bestTier = -1;
    for (const [t, arr] of byTier.entries()) {
      if (arr.length >= 2 && t > bestTier) bestTier = t;
    }
    if (bestTier < 0) return null;
    const list = byTier.get(bestTier);
    // 选间距最小的一对，或任意两颗
    let bestPair = [list[0], list[1]];
    let bestD = Infinity;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const d = Math.hypot(list[i].x - list[j].x, list[i].y - list[j].y);
        if (d < bestD) {
          bestD = d;
          bestPair = [list[i], list[j]];
        }
      }
    }
    return bestPair;
  };

  const grantPropCharge = (propId, reasonZh, reasonEn) => {
    sim.props[propId] = (sim.props[propId] || 0) + 1;
    const def = PROP_DEFS.find((p) => p.id === propId);
    if (def) {
      addFloat(W / 2, 138, `${def.icon} ${zh ? `${reasonZh} · ${def.zh} +1` : `${reasonEn} · ${def.en} +1`}`, "#86efac", 15);
    }
    renderProps();
  };

  const checkMilestones = (createdTier) => {
    if (createdTier === 7 && !sim.milestones.has("t8")) {
      sim.milestones.add("t8");
      grantPropCharge("hammer", "合出8阶奖励", "T8 Bonus");
    } else if (createdTier === 8 && !sim.milestones.has("t9")) {
      sim.milestones.add("t9");
      grantPropCharge("vacuum", "合出9阶奖励", "T9 Bonus");
    } else if (createdTier === 9 && !sim.milestones.has("t10")) {
      sim.milestones.add("t10");
      grantPropCharge("rainbow", "合出10阶奖励", "T10 Bonus");
    } else if (createdTier === 10) {
      // 每次合出 11 阶镇馆大西瓜都送磁铁 + 换位，助力冲刺双 11 阶核爆！
      grantPropCharge("magnet", "合出11阶神迹", "T11 Miracle");
      sim.props.swap = (sim.props.swap || 0) + 1;
      renderProps();
    }
  };

  const triggerTwin11Supernova = (a, b) => {
    a.merged = true;
    b.merged = true;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    sim.twin11Count++;
    sim.score += 5000;
    sim.shakeVisual = 22;
    playFeverFanfare();

    // 三重彩虹核爆冲击波 + 炫彩粒子雨
    sim.rings.push(
      { x: mx, y: my, r: 24, maxR: 260, color: "#fde047", life: 1 },
      { x: mx, y: my, r: 14, maxR: 220, color: "#f43f5e", life: 1 },
      { x: mx, y: my, r: 8, maxR: 180, color: "#38bdf8", life: 1 }
    );
    const colors = ["#fde047", "#f43f5e", "#38bdf8", "#4ade80", "#c084fc", "#ffffff"];
    for (let k = 0; k < 6; k++) {
      spawnBurst(mx + (Math.random() - 0.5) * 80, my + (Math.random() - 0.5) * 80, colors[k], 14);
    }
    // 温和震开周围球体让版面重新落稳
    for (const o of sim.balls) {
      if (o.merged) continue;
      const dx = o.x - mx;
      const dy = o.y - my;
      const d = Math.hypot(dx, dy) || 1;
      o.vx += (dx / d) * 3.5;
      o.vy -= 3.5;
    }

    sim.props.rainbow = (sim.props.rainbow || 0) + 1;
    sim.props.hammer = (sim.props.hammer || 0) + 1;
    addFloat(W / 2, Math.max(150, my - 30), zh ? "🌟 镇馆双星大爆裂!! +5,000 分！" : "🌟 TWIN-STAR SUPERNOVA!! +5,000!", "#fde047", 21);
    addFloat(W / 2, Math.max(182, my), zh ? "🎁 奖励 🌈彩虹球 +1 & 🎯拆弹锤 +1" : "🎁 +1 Rainbow & +1 Hammer!", "#86efac", 15);
    ctx.toast(zh ? "🌟 触发双 11 阶镇馆双星大爆裂！+5,000 分并补给双道具！" : "🌟 Twin-11 Supernova! +5,000 pts & +2 props!");
    syncHud();
    renderProps();
  };

  /**
   * 统一升级合成结算（支持普通碰撞、彩虹万能球进化、黄金磁铁隔空吸合）
   */
  const createUpgradedOrb = (nextT, mx, my, vx = 0, vy = -2.2, labelPrefix = "") => {
    const ntDef = SUIKA_TIERS[nextT];
    const cx = Math.max(WALL + ntDef.r, Math.min(W - WALL - ntDef.r, mx));
    const cy = Math.max(DANGER_Y + 6, Math.min(FLOOR_Y - ntDef.r, my));
    const orb = {
      id: sim.nextId++,
      tier: nextT,
      r: ntDef.r,
      x: cx,
      y: cy,
      vx,
      vy,
      age: 20,
      scale: 0.45,
      merged: false,
      isRainbow: false,
    };

    sim.combo++;
    sim.comboTimer = 55;
    const bonus = Math.round(ntDef.score * (1 + (sim.combo - 1) * 0.35));
    sim.score += bonus;
    if (nextT > sim.maxTier) sim.maxTier = nextT;

    sim.rings.push({ x: cx, y: cy, r: ntDef.r * 0.5, maxR: ntDef.r * 2.0, color: ntDef.color, life: 1 });
    spawnBurst(cx, cy, ntDef.color, 14 + nextT * 2);
    addFloat(
      cx,
      cy - 10,
      labelPrefix ? `${labelPrefix} +${bonus}` : (sim.combo >= 2 ? `${sim.combo}连爆! +${bonus}` : `+${bonus}`),
      ntDef.ring,
      sim.combo >= 2 ? 19 : 15
    );

    if (nextT >= 10) {
      playFeverFanfare();
      sim.shakeVisual = 16;
      addFloat(W / 2, 185, zh ? "👑 合出终极镇馆大西瓜 UR!!" : "👑 GRAND UR SYNTHESIZED!", "#fde047", 22);
    } else {
      playPegBounce(nextT + sim.combo, nextT >= 6 ? "orange" : "blue");
      if (nextT >= 6) sim.shakeVisual = Math.max(sim.shakeVisual, 6);
    }

    // 4 连爆自动免费补给 1 枚当前最缺的道具（单局最多靠连爆领 3 次）
    if (sim.combo === 4 && sim.comboCharges < 3) {
      sim.comboCharges++;
      const sorted = [...PROP_DEFS].sort((p1, p2) => (sim.props[p1.id] || 0) - (sim.props[p2.id] || 0));
      grantPropCharge(sorted[0].id, "4连爆补给", "4× Combo");
    }

    checkMilestones(nextT);
    syncHud();
    return orb;
  };

  const executeMagnetPair = (a, b) => {
    sim.beams.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, life: 1, color: "#38bdf8" });
    sim.props.magnet = Math.max(0, sim.props.magnet - 1);
    cancelToolMode();
    playPegPowerup();

    if (a.tier >= 10 && b.tier >= 10) {
      triggerTwin11Supernova(a, b);
      sim.balls = sim.balls.filter((x) => !x.merged);
      saveCp();
      return;
    }

    a.merged = true;
    b.merged = true;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const orb = createUpgradedOrb(a.tier + 1, mx, my, 0, -2.5, zh ? "🧲 磁力吸合!" : "🧲 FUSED!");
    sim.balls = sim.balls.filter((x) => !x.merged);
    sim.balls.push(orb);
    renderProps();
    saveCp();
  };

  const renderToolBanner = () => {
    if (!toolBannerEl) return;
    if (!sim.activeTool) {
      toolBannerEl.style.display = "none";
      canvasWrap?.classList.remove("tool-targeting");
      return;
    }
    canvasWrap?.classList.add("tool-targeting");
    toolBannerEl.style.display = "flex";

    let text = "";
    let extraBtn = "";
    if (sim.activeTool === "hammer") {
      text = zh ? "🎯 精准拆弹锤：点击画布上任意 1 颗球（1~10阶）立即敲碎！" : "🎯 Tap any T1-T10 orb to shatter!";
    } else if (sim.activeTool === "swap") {
      text = sim.swapFirstId
        ? (zh ? "🔀 第 2 步：点击第 2 颗球瞬间互换位置！" : "🔀 Step 2: Tap 2nd orb to swap!")
        : (zh ? "🔀 第 1 步：点击选第 1 颗要互换位置的球！" : "🔀 Step 1: Tap 1st orb to swap!");
    } else if (sim.activeTool === "magnet") {
      text = zh ? "🧲 黄金磁铁：点任意有同阶配对的球，或一键自动吸最高阶！" : "🧲 Tap an orb with a mate, or Auto-Fuse highest pair!";
      extraBtn = `<button class="btn sm" id="btnSkMagAuto" style="padding:4px 9px;font-size:11.5px">⚡ ${zh ? "自动吸最高阶" : "Auto Highest"}</button>`;
    }

    toolBannerEl.innerHTML = `
      <span style="flex:1;min-width:0;font-size:12px;font-weight:800;color:#fde047">${text}</span>
      <div style="display:flex;gap:6px;flex-shrink:0">
        ${extraBtn}
        <button class="chip-btn" id="btnSkToolCancel" style="font-size:11px;padding:3px 9px">✕ ${zh ? "取消" : "Cancel"}</button>
      </div>
    `;
    toolBannerEl.querySelector("#btnSkToolCancel").onclick = cancelToolMode;
    const autoBtn = toolBannerEl.querySelector("#btnSkMagAuto");
    if (autoBtn) {
      autoBtn.onclick = () => {
        const pair = findHighestSamePair();
        if (!pair) {
          ctx.toast(zh ? "🧲 场上暂无成对的同阶球！" : "🧲 No matching pair on board!");
          cancelToolMode();
          return;
        }
        executeMagnetPair(pair[0], pair[1]);
      };
    }
  };

  const handlePropRefill = async (propDef) => {
    if (sim.gameOver || sim.buyingProp) return;
    if (sim.dustBuysUsed >= MAX_DUST_BUYS) {
      return ctx.toast(zh ? `⚠️ 本局金粉补货已达上限 (${MAX_DUST_BUYS} 次)，合出高阶球可继续免费充能！` : `⚠️ Per-run dust refill cap (${MAX_DUST_BUYS}) reached!`);
    }
    const curDust = Number(ctx.profile?.dust) || 0;
    if (curDust < propDef.cost) {
      return ctx.toast(zh ? `✨ 修复金粉不足（需要 ${propDef.cost} 金粉，当前 ${curDust}）` : `✨ Need ${propDef.cost} Dust (have ${curDust})`);
    }
    sim.buyingProp = true;
    renderProps();
    const res = await apiPost("/api/v1/arcade", {
      action: "buy_prop",
      game: "suika",
      run_token: runToken,
      prop_id: propDef.id,
    });
    sim.buyingProp = false;
    if (!res.ok) {
      renderProps();
      return ctx.toast(res.data?.error || (zh ? "补货失败，请重试" : "Refill failed"));
    }
    if (res.data.profile) ctx.setProfile(res.data.profile);
    sim.dustBuysUsed = Number(res.data.buys_used) || (sim.dustBuysUsed + 1);
    sim.props[propDef.id] = (sim.props[propDef.id] || 0) + 1;
    playPegPowerup();
    ctx.toast(zh ? `✨ 消耗 ${propDef.cost} 金粉补货「${propDef.zh} +1」！（本局剩余补货 ${Math.max(0, MAX_DUST_BUYS - sim.dustBuysUsed)} 次）` : `✨ Refilled ${propDef.en} +1 (-${propDef.cost} Dust)`);
    renderProps();
    saveCp();
  };

  const triggerPropButton = (propId) => {
    if (sim.gameOver) return;
    const def = PROP_DEFS.find((p) => p.id === propId);
    if (!def) return;
    const count = sim.props[propId] || 0;

    if (count <= 0) {
      handlePropRefill(def);
      return;
    }

    // 再次点击当前已激活的点选道具 = 取消
    if (sim.activeTool === propId) {
      cancelToolMode();
      return;
    }

    if (propId === "shake") {
      cancelToolMode();
      sim.props.shake--;
      sim.shakeVisual = 18;
      sim.shakeAttractTicks = 50; // 晃动附带 0.8s 同阶微引力，连爆率大增！
      playPegPowerup();
      for (const b of sim.balls) {
        b.vy -= 5.8 + Math.random() * 3.8;
        b.vx += (Math.random() - 0.5) * 7.5;
      }
      addFloat(W / 2, 165, zh ? "📦 强力晃箱 + 同阶微引力！" : "📦 SUPER CRATE SHAKE!", "#60a5fa", 18);
      renderProps();
      saveCp();
      return;
    }

    if (propId === "vacuum") {
      cancelToolMode();
      const targets = sim.balls.filter((b) => !b.merged && !b.isRainbow && b.tier <= 2);
      if (!targets.length) {
        ctx.toast(zh ? "🧹 场上目前没有 1~3 阶小球，帮你省下吸尘器啦！" : "🧹 No T1-T3 small orbs to vacuum!");
        return;
      }
      sim.props.vacuum--;
      const targetIds = new Set(targets.map((b) => b.id));
      for (const t of targets) {
        spawnBurst(t.x, t.y, "#38bdf8", 12);
        sim.rings.push({ x: t.x, y: t.y, r: 6, maxR: t.r * 2.1, color: "#38bdf8", life: 1 });
      }
      sim.balls = sim.balls.filter((b) => !targetIds.has(b.id));
      for (const rem of sim.balls) rem.vy += 1.2;
      const bonus = targets.length * 15;
      sim.score += bonus;
      sim.shakeVisual = 8;
      playFeverFanfare();
      addFloat(W / 2, 175, zh ? `🧹 吸尘清场！吸走 ${targets.length} 颗底层杂鱼 +${bonus}` : `🧹 Vacuumed ${targets.length} small orbs +${bonus}!`, "#38bdf8", 17);
      syncHud();
      renderProps();
      saveCp();
      return;
    }

    if (propId === "rainbow") {
      cancelToolMode();
      if (sim.curIsRainbow) {
        ctx.toast(zh ? "🌈 当前待落球已经是万能彩虹球啦，直接落下去吧！" : "🌈 Current orb is already a Rainbow Wildcard!");
        return;
      }
      sim.props.rainbow--;
      sim.curIsRainbow = true;
      playPegPowerup();
      addFloat(W / 2, 128, zh ? "🌈 万能彩虹球已装填！碰任意球直升 +1 阶！" : "🌈 RAINBOW ORB ARMED! Evolves any orb +1!", "#fde047", 16);
      syncHud();
      renderProps();
      saveCp();
      return;
    }

    if (propId === "hammer") {
      if (!sim.balls.some((b) => !b.merged && !b.isRainbow && b.tier <= 9)) {
        ctx.toast(zh ? "🎯 场上还没有可敲碎的 1~10 阶球！" : "🎯 No T1-T10 orbs on board!");
        return;
      }
      sim.activeTool = "hammer";
      sim.swapFirstId = null;
      renderToolBanner();
      renderProps();
      return;
    }

    if (propId === "swap") {
      if (sim.balls.filter((b) => !b.merged).length < 2) {
        ctx.toast(zh ? "🔀 场上至少需要 2 颗球才能互换位置！" : "🔀 Need at least 2 orbs to swap!");
        return;
      }
      sim.activeTool = "swap";
      sim.swapFirstId = null;
      renderToolBanner();
      renderProps();
      return;
    }

    if (propId === "magnet") {
      if (!findHighestSamePair()) {
        ctx.toast(zh ? "🧲 场上暂时没有成对的同阶球，先落几颗再用！" : "🧲 No matching same-tier pair yet!");
        return;
      }
      sim.activeTool = "magnet";
      sim.swapFirstId = null;
      renderToolBanner();
      renderProps();
    }
  };

  const renderProps = () => {
    if (!propGridEl) return;
    const buysLeft = Math.max(0, MAX_DUST_BUYS - sim.dustBuysUsed);
    propGridEl.innerHTML = PROP_DEFS.map((p) => {
      const cnt = sim.props[p.id] || 0;
      const armed = sim.activeTool === p.id;
      const canBuy = cnt === 0 && buysLeft > 0;
      const disabled = sim.gameOver || sim.buyingProp || (cnt === 0 && buysLeft <= 0);
      return `
        <button class="sk-prop-btn ${armed ? "armed" : ""} ${canBuy ? "refill" : ""}" data-sk-prop="${p.id}" title="${esc(zh ? p.tip_zh : p.tip_en)}" ${disabled ? "disabled" : ""}>
          <div class="sk-prop-top">
            <span class="sk-prop-ico">${p.icon}</span>
            <span class="sk-prop-cnt ${cnt > 0 ? "has" : ""}">${cnt > 0 ? `×${cnt}` : (canBuy ? `✨${p.cost}` : "0")}</span>
          </div>
          <div class="sk-prop-name">${esc(zh ? p.zh : p.en)}</div>
        </button>`;
    }).join("");

    propGridEl.querySelectorAll("[data-sk-prop]").forEach((btn) => {
      btn.onclick = () => triggerPropButton(btn.dataset.skProp);
    });

    if (propMetaEl) {
      const curDust = Number(ctx.profile?.dust) || 0;
      propMetaEl.innerHTML = zh
        ? `💡 用完可花金粉补货（本局余 <strong>${buysLeft}/${MAX_DUST_BUYS}</strong> 次 · 金粉 <strong>${curDust}</strong>）`
        : `💡 Refill with Dust (<strong>${buysLeft}/${MAX_DUST_BUYS}</strong> left · Dust <strong>${curDust}</strong>)`;
    }
  };

  syncHud();
  renderProps();

  const clampAimX = (rawX) => {
    const r = sim.curIsRainbow ? RAINBOW_R : SUIKA_TIERS[sim.curTier].r;
    return Math.max(WALL + r + 2, Math.min(W - WALL - r - 2, rawX));
  };

  const pointerPos = (ev) => {
    const rect = canvas.getBoundingClientRect();
    const src = ev.changedTouches?.[0] || ev.touches?.[0] || ev;
    return {
      x: ((src.clientX - rect.left) / rect.width) * W,
      y: ((src.clientY - rect.top) / rect.height) * H,
    };
  };

  const findBallAt = (px, py, pad = 14) => {
    let best = null;
    let bestDist = Infinity;
    for (const b of sim.balls) {
      if (b.merged) continue;
      const d = Math.hypot(b.x - px, b.y - py);
      if (d <= b.r + pad && d < bestDist) {
        best = b;
        bestDist = d;
      }
    }
    return best;
  };

  const handleToolTap = (px, py) => {
    const target = findBallAt(px, py, 16);
    if (!target) {
      addFloat(px, Math.max(130, py), zh ? "请点中一颗文物球！" : "Tap directly on an orb!", "#fca5a5", 13);
      return;
    }

    if (sim.activeTool === "hammer") {
      if (target.isRainbow) {
        addFloat(target.x, target.y - 16, zh ? "彩虹球不能敲碎哦" : "Cannot smash Rainbow!", "#fca5a5", 13);
        return;
      }
      if (target.tier >= 10) {
        addFloat(target.x, target.y - 20, zh ? "🛡️ 11阶镇馆重器受保护！" : "🛡️ T11 Grand UR protected!", "#fde047", 14);
        return;
      }
      sim.props.hammer = Math.max(0, sim.props.hammer - 1);
      sim.balls = sim.balls.filter((b) => b.id !== target.id);
      sim.rings.push({ x: target.x, y: target.y, r: 8, maxR: target.r * 2.2, color: "#fb7185", life: 1 });
      spawnBurst(target.x, target.y, "#fb7185", 26);
      sim.shakeVisual = 8;
      playPegPowerup();
      addFloat(target.x, target.y, zh ? `🎯 精准敲碎 ${target.tier + 1} 阶！` : `🎯 Smashed T${target.tier + 1}!`, "#fb7185", 17);
      cancelToolMode();
      saveCp();
      return;
    }

    if (sim.activeTool === "swap") {
      if (!sim.swapFirstId) {
        sim.swapFirstId = target.id;
        playPegLaunch();
        renderToolBanner();
        return;
      }
      if (sim.swapFirstId === target.id) {
        sim.swapFirstId = null;
        renderToolBanner();
        return;
      }
      const first = sim.balls.find((b) => !b.merged && b.id === sim.swapFirstId);
      if (!first) {
        sim.swapFirstId = target.id;
        renderToolBanner();
        return;
      }
      const ax = first.x;
      const ay = first.y;
      const bx = target.x;
      const by = target.y;

      first.x = Math.max(WALL + first.r + 1, Math.min(W - WALL - first.r - 1, bx));
      first.y = Math.max(DANGER_Y + 4, Math.min(FLOOR_Y - first.r - 1, by));
      target.x = Math.max(WALL + target.r + 1, Math.min(W - WALL - target.r - 1, ax));
      target.y = Math.max(DANGER_Y + 4, Math.min(FLOOR_Y - target.r - 1, ay));
      first.vx = 0; first.vy = 0;
      target.vx = 0; target.vy = 0;

      sim.beams.push({ x1: first.x, y1: first.y, x2: target.x, y2: target.y, life: 1, color: "#fde047" });
      spawnBurst(first.x, first.y, "#fde047", 18);
      spawnBurst(target.x, target.y, "#fde047", 18);
      sim.props.swap = Math.max(0, sim.props.swap - 1);
      playPegPowerup();
      addFloat((first.x + target.x) / 2, (first.y + target.y) / 2 - 14, zh ? "🔀 乾坤大挪移！" : "🔀 SWAPPED!", "#fde047", 18);
      cancelToolMode();
      saveCp();
      return;
    }

    if (sim.activeTool === "magnet") {
      if (target.isRainbow) {
        addFloat(target.x, target.y - 16, zh ? "请点普通文物球" : "Tap a regular orb", "#fca5a5", 13);
        return;
      }
      const mates = sim.balls.filter((b) => !b.merged && !b.isRainbow && b.id !== target.id && b.tier === target.tier);
      if (!mates.length) {
        addFloat(target.x, target.y - 18, zh ? `场上没有另一颗 ${target.tier + 1} 阶球哦！` : `No matching T${target.tier + 1} mate!`, "#fca5a5", 14);
        return;
      }
      mates.sort((m1, m2) => Math.hypot(m1.x - target.x, m1.y - target.y) - Math.hypot(m2.x - target.x, m2.y - target.y));
      executeMagnetPair(target, mates[0]);
    }
  };

  const dropCurrent = () => {
    if (sim.gameOver || sim.dropCd > 0 || sim.activeTool) return;
    const isRb = sim.curIsRainbow;
    const r = isRb ? RAINBOW_R : SUIKA_TIERS[sim.curTier].r;
    const x = clampAimX(sim.aimX);
    sim.balls.push({
      id: sim.nextId++,
      tier: sim.curTier,
      r,
      x,
      y: DROP_Y,
      vx: (Math.random() - 0.5) * 0.35,
      vy: 1.6,
      age: 0,
      scale: 1,
      merged: false,
      isRainbow: isRb,
    });
    playPegLaunch();
    if (isRb) {
      sim.curIsRainbow = false;
    } else {
      sim.curTier = sim.nextTier;
      sim.nextTier = pickDropTier();
    }
    sim.dropCd = 24;
    sim.aimX = clampAimX(sim.aimX);
    syncHud();
    saveCp();
  };

  let lastTouchAt = 0;
  canvas.onmousemove = (e) => {
    const pt = pointerPos(e);
    if (sim.activeTool) {
      const hovered = findBallAt(pt.x, pt.y, 10);
      sim.hoverBallId = hovered ? hovered.id : null;
    } else {
      sim.hoverBallId = null;
      sim.aimX = clampAimX(pt.x);
    }
  };
  canvas.addEventListener("touchstart", (e) => {
    if (e.cancelable) e.preventDefault();
    lastTouchAt = Date.now();
    const pt = pointerPos(e);
    if (sim.activeTool) {
      const hovered = findBallAt(pt.x, pt.y, 16);
      sim.hoverBallId = hovered ? hovered.id : null;
    } else {
      sim.aimX = clampAimX(pt.x);
    }
  }, { passive: false });
  canvas.addEventListener("touchmove", (e) => {
    if (e.cancelable) e.preventDefault();
    const pt = pointerPos(e);
    if (!sim.activeTool) sim.aimX = clampAimX(pt.x);
  }, { passive: false });
  canvas.addEventListener("touchend", (e) => {
    if (e.cancelable) e.preventDefault();
    lastTouchAt = Date.now();
    const pt = pointerPos(e);
    if (sim.activeTool) {
      handleToolTap(pt.x, pt.y);
    } else {
      dropCurrent();
    }
  }, { passive: false });
  canvas.onclick = (e) => {
    if (Date.now() - lastTouchAt < 500) return;
    const pt = pointerPos(e);
    if (sim.activeTool) {
      handleToolTap(pt.x, pt.y);
    } else {
      sim.aimX = clampAimX(pt.x);
      dropCurrent();
    }
  };

  root.querySelector("#btnSkRestart").onclick = () => {
    sim.settled = true; // 阻止旧帧退出时覆盖已清空的新局存档
    cleanupListeners();
    clearArcadeCheckpoint(uid, "suika");
    mountSuikaGame(root, ctx, arcadeState, true);
  };

  const finishSuika = async () => {
    if (sim.settled) return;
    sim.settled = true;
    sim.gameOver = true;
    cancelToolMode();
    cleanupListeners();
    clearArcadeCheckpoint(uid, "suika");

    const res = await apiPost("/api/v1/arcade", {
      action: "finish",
      game: "suika",
      run_token: runToken,
      score: sim.score,
      metric: sim.maxTier,
      won: sim.maxTier >= 10,
      telemetry: { elapsed_ms: Math.max(0, Date.now() - (sim.startedAt || Date.now())) },
    });
    if (res.ok) {
      arcadeState.stats = res.data.stats;
      if (res.data.profile) ctx.setProfile(res.data.profile);
      if (res.data.xp_award) window.dispatchEvent(new CustomEvent("cc-arcade-xp", { detail: res.data.xp_award }));
    }
    const rew = res.data?.rewards || {};
    const ov = root.querySelector("#skOverlay");
    if (!ov) return;
    ov.style.display = "flex";
    ov.innerHTML = `
      <div class="pg-overlay-card" style="max-width:360px">
        <div style="font-size:44px">${sim.maxTier >= 10 ? "👑" : "🍉"}</div>
        <h3 style="margin:6px 0;color:var(--gold)">${zh ? "大都会文物箱装满啦！" : "Artifact Crate Full!"}</h3>
        <div style="font-size:28px;font-weight:950;color:#fff">${sim.score.toLocaleString()} <span style="font-size:12px;color:var(--gold)">PTS</span></div>
        <div style="font-size:12px;color:#cbd5e1;margin:4px 0 10px">
          ${zh ? `最高合成：${SUIKA_TIERS[sim.maxTier].name_zh}` : `Highest Tier: ${SUIKA_TIERS[sim.maxTier].name_en}`}
          ${sim.twin11Count > 0 ? (zh ? ` · 🌟 双星大爆裂 ×${sim.twin11Count}` : ` · 🌟 Supernova ×${sim.twin11Count}`) : ""}
        </div>
        <div style="display:flex;gap:6px;justify-content:center;flex-wrap:wrap;margin-bottom:14px">
          ${rew.xp ? `<span class="badge" style="background:rgba(56,189,248,.22);color:#7dd3fc;padding:5px 9px">⭐ +${rew.xp} XP</span>` : ""}
          ${rew.dust ? `<span class="badge" style="background:rgba(245,197,66,.22);color:#fde047;padding:5px 9px">✨ +${rew.dust} 金粉</span>` : ""}
          ${rew.free_crates ? `<span class="badge" style="background:rgba(34,197,94,.22);color:#86efac;padding:5px 9px">📦 +1 免费木箱！</span>` : ""}
          ${rew.mahogany_crates ? `<span class="badge" style="background:rgba(251,146,60,.28);color:#fed7aa;padding:5px 9px">🪵 +1 高闪红木箱！</span>` : ""}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn blue" id="btnSkPoster" style="flex:1">📸 ${zh ? "晒战报 / 踢馆" : "Flex Poster"}</button>
          <button class="btn" id="btnSkAgain" style="flex:1">🔄 ${zh ? "再来一局！" : "Play Again!"}</button>
        </div>
      </div>`;
    ov.querySelector("#btnSkPoster").onclick = () => openArcadePosterModal(ctx, {
      gameId: "suika",
      primaryValue: sim.score,
      subLine: zh ? `最高合成：${SUIKA_TIERS[sim.maxTier].name_zh}${sim.twin11Count ? ` · 🌟 双星核爆 ×${sim.twin11Count}` : ""}` : `Max Tier: ${SUIKA_TIERS[sim.maxTier].name_en}`,
      highlightTag: sim.maxTier >= 10 ? (zh ? "👑 合成 11 阶镇馆大西瓜 UR！" : "👑 GRAND T11 UR!") : "",
      artifact: imgs[sim.maxTier]?.art || artifacts[0] || null,
    });
    ov.querySelector("#btnSkAgain").onclick = () => mountSuikaGame(root, ctx, arcadeState, true);
  };

  const step = () => {
    if (mySeq !== loopSeq || !document.body.contains(canvas)) {
      cleanupListeners();
      saveCp();
      return;
    }
    if (++sim.frameTick % 60 === 0) saveCp();

    if (sim.dropCd > 0) sim.dropCd--;
    if (sim.comboTimer > 0) sim.comboTimer--;
    else sim.combo = 0;
    if (sim.shakeVisual > 0) sim.shakeVisual = Math.max(0, sim.shakeVisual - 0.85);
    if (sim.shakeAttractTicks > 0) sim.shakeAttractTicks--;

    if (!sim.gameOver) {
      const dt = 1 / SUBSTEPS;
      const toAdd = [];

      // 晃箱后的短暂同阶微引力（让相邻同阶球更容易滚到一起合并）
      if (sim.shakeAttractTicks > 0) {
        const len = sim.balls.length;
        for (let i = 0; i < len; i++) {
          const a = sim.balls[i];
          if (a.merged || a.isRainbow) continue;
          for (let j = i + 1; j < len; j++) {
            const b = sim.balls[j];
            if (b.merged || b.isRainbow || a.tier !== b.tier) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.hypot(dx, dy);
            if (d > a.r + b.r && d < 185) {
              const pull = 0.24;
              a.vx += (dx / d) * pull;
              a.vy += (dy / d) * pull;
              b.vx -= (dx / d) * pull;
              b.vy -= (dy / d) * pull;
            }
          }
        }
      }

      for (let s = 0; s < SUBSTEPS; s++) {
        for (const b of sim.balls) {
          if (b.merged) continue;
          b.vy += GRAVITY * dt;
          b.vx *= 0.996;
          b.vy *= 0.998;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          if (s === 0) {
            b.age++;
            if (b.scale < 1) b.scale = Math.min(1, b.scale + 0.08);
          }

          // 左右箱壁与底板碰撞
          if (b.x - b.r < WALL) { b.x = WALL + b.r; b.vx = Math.abs(b.vx) * 0.3; }
          if (b.x + b.r > W - WALL) { b.x = W - WALL - b.r; b.vx = -Math.abs(b.vx) * 0.3; }
          if (b.y + b.r > FLOOR_Y) { b.y = FLOOR_Y - b.r; b.vy = -Math.abs(b.vy) * 0.2; b.vx *= 0.92; }
        }

        // 圆球两两碰撞 & 同阶合成吞噬 / 彩虹万能球进化 / 双 11 阶镇馆双星大爆裂！
        const n = sim.balls.length;
        for (let i = 0; i < n; i++) {
          const a = sim.balls[i];
          if (a.merged) continue;
          for (let j = i + 1; j < n; j++) {
            const b = sim.balls[j];
            if (b.merged) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const distSq = dx * dx + dy * dy;
            const minD = a.r + b.r;
            if (distSq < minD * minD) {
              // 1) 🌈 万能彩虹球：碰谁谁强行进化 +1 阶！
              if (a.isRainbow !== b.isRainbow) {
                const rb = a.isRainbow ? a : b;
                const tgt = a.isRainbow ? b : a;
                if (tgt.tier < SUIKA_TIERS.length - 1) {
                  rb.merged = true;
                  tgt.merged = true;
                  const upgraded = createUpgradedOrb(
                    tgt.tier + 1,
                    tgt.x,
                    tgt.y,
                    tgt.vx * 0.3,
                    -2.4,
                    zh ? "🌈 万能升阶!" : "🌈 EVOLVED!"
                  );
                  toAdd.push(upgraded);
                } else {
                  // 碰到 11 阶巨无霸：彩虹神迹祝福 +2,500 分！
                  rb.merged = true;
                  sim.score += 2500;
                  sim.shakeVisual = 14;
                  playFeverFanfare();
                  sim.rings.push({ x: tgt.x, y: tgt.y, r: tgt.r * 0.6, maxR: tgt.r * 2.2, color: "#fde047", life: 1 });
                  spawnBurst(tgt.x, tgt.y, "#fde047", 30);
                  addFloat(tgt.x, tgt.y - 20, zh ? "🌈 彩虹神迹祝福 +2,500！" : "🌈 RAINBOW BLESSING +2,500!", "#fde047", 19);
                  syncHud();
                }
                continue;
              }

              // 2) 普通同阶合成（1~10 阶）& 双 11 阶镇馆双星大爆裂！
              if (!a.isRainbow && !b.isRainbow && a.tier === b.tier) {
                if (a.tier >= SUIKA_TIERS.length - 1) {
                  triggerTwin11Supernova(a, b);
                  continue;
                }
                a.merged = true;
                b.merged = true;
                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                toAdd.push(createUpgradedOrb(a.tier + 1, mx, my, (a.vx + b.vx) * 0.35, -2.2));
                continue;
              }

              // 3) 普通刚体碰撞推离 + 弹性冲量
              const dist = Math.sqrt(distSq) || 0.001;
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = minD - dist;
              const totalMass = a.r * a.r + b.r * b.r;
              const ratioA = (b.r * b.r) / totalMass;
              const ratioB = (a.r * a.r) / totalMass;
              a.x -= nx * overlap * ratioA;
              a.y -= ny * overlap * ratioA;
              b.x += nx * overlap * ratioB;
              b.y += ny * overlap * ratioB;

              const rvx = b.vx - a.vx;
              const rvy = b.vy - a.vy;
              const velAlongNormal = rvx * nx + rvy * ny;
              if (velAlongNormal < 0) {
                const restitution = 0.2;
                const imp = -(1 + restitution) * velAlongNormal;
                a.vx -= imp * nx * ratioA;
                a.vy -= imp * ny * ratioA;
                b.vx += imp * nx * ratioB;
                b.vy += imp * ny * ratioB;
              }
            }
          }
        }
      }

      const hadRemoval = sim.balls.some((b) => b.merged);
      if (hadRemoval || toAdd.length) {
        sim.balls = sim.balls.filter((b) => !b.merged);
        if (toAdd.length) sim.balls.push(...toAdd);
      }

      // 红线溢出 2.5 秒心跳倒计时判定
      const overflowing = sim.balls.some((b) => b.age > 55 && b.y - b.r < DANGER_Y);
      if (overflowing) {
        sim.dangerTime += 1 / 60;
        if (sim.dangerTime >= 2.5) {
          finishSuika();
        }
      } else {
        sim.dangerTime = Math.max(0, sim.dangerTime - 0.04);
      }
    }

    // 粒子 / 飘字 / 光环 / 磁力换位光束更新
    for (let i = sim.particles.length - 1; i >= 0; i--) {
      const p = sim.particles[i];
      p.x += p.vx; p.y += p.vy; p.vy += 0.1; p.life -= p.decay;
      if (p.life <= 0) sim.particles.splice(i, 1);
    }
    for (let i = sim.floats.length - 1; i >= 0; i--) {
      const f = sim.floats[i];
      f.y -= 1.2; f.life -= 0.02;
      if (f.life <= 0) sim.floats.splice(i, 1);
    }
    for (let i = sim.rings.length - 1; i >= 0; i--) {
      const rg = sim.rings[i];
      rg.r += 4.8; rg.life = Math.max(0, 1 - rg.r / rg.maxR);
      if (rg.life <= 0) sim.rings.splice(i, 1);
    }
    for (let i = sim.beams.length - 1; i >= 0; i--) {
      sim.beams[i].life -= 0.045;
      if (sim.beams[i].life <= 0) sim.beams.splice(i, 1);
    }

    // ================= 绘制大都会玻璃文物合成箱 =================
    const now = Date.now();
    c2d.save();
    if (sim.shakeVisual > 0.2) {
      c2d.translate((Math.random() - 0.5) * sim.shakeVisual, (Math.random() - 0.5) * sim.shakeVisual);
    }

    const bg = c2d.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#0f172a");
    bg.addColorStop(1, "#070b15");
    c2d.fillStyle = bg;
    c2d.fillRect(0, 0, W, H);

    // 玻璃箱壁
    c2d.fillStyle = "#1e293b";
    c2d.fillRect(0, 90, WALL, H - 90);
    c2d.fillRect(W - WALL, 90, WALL, H - 90);
    c2d.fillRect(0, FLOOR_Y, W, H - FLOOR_Y);
    c2d.strokeStyle = sim.activeTool ? "rgba(253, 224, 71, 0.85)" : "rgba(245, 197, 66, 0.35)";
    c2d.lineWidth = sim.activeTool ? 3 : 2;
    c2d.strokeRect(WALL, 92, W - WALL * 2, FLOOR_Y - 92);

    // 红线警戒线
    c2d.save();
    c2d.setLineDash([7, 6]);
    c2d.strokeStyle = sim.dangerTime > 0 ? `rgba(239, 68, 68, ${0.55 + Math.sin(now / 80) * 0.45})` : "rgba(239, 68, 68, 0.35)";
    c2d.lineWidth = sim.dangerTime > 0 ? 3 : 1.5;
    c2d.beginPath();
    c2d.moveTo(WALL, DANGER_Y);
    c2d.lineTo(W - WALL, DANGER_Y);
    c2d.stroke();
    c2d.restore();

    if (sim.dangerTime > 0) {
      const rem = Math.max(0, 2.5 - sim.dangerTime).toFixed(1);
      c2d.fillStyle = "#fca5a5";
      c2d.font = "900 12px system-ui, sans-serif";
      c2d.textAlign = "right";
      c2d.fillText(`⚠️ ${rem}s`, W - WALL - 6, DANGER_Y - 5);
    }

    // 投放瞄准虚线 + 待投放预览文物球（瞄准道具时不显示落球准星避免误解）
    if (!sim.gameOver && !sim.activeTool && sim.dropCd <= 8) {
      const curR = sim.curIsRainbow ? RAINBOW_R : SUIKA_TIERS[sim.curTier].r;
      const ax = clampAimX(sim.aimX);
      c2d.save();
      c2d.setLineDash([4, 5]);
      c2d.strokeStyle = sim.curIsRainbow ? "rgba(244, 114, 182, 0.72)" : "rgba(253, 224, 71, 0.4)";
      c2d.lineWidth = sim.curIsRainbow ? 2.2 : 1.5;
      c2d.beginPath();
      c2d.moveTo(ax, DROP_Y + curR);
      c2d.lineTo(ax, FLOOR_Y);
      c2d.stroke();
      c2d.restore();

      if (sim.curIsRainbow) {
        drawRainbowOrb(c2d, ax, DROP_Y, curR, now);
      } else {
        drawOrb(c2d, ax, DROP_Y, curR, sim.curTier, imgs[sim.curTier]?.img);
      }
    }

    // 绘制所有文物球 + 道具瞄准高亮圈
    for (const b of sim.balls) {
      if (b.isRainbow) {
        drawRainbowOrb(c2d, b.x, b.y, b.r * b.scale, now);
      } else {
        drawOrb(c2d, b.x, b.y, b.r * b.scale, b.tier, imgs[b.tier]?.img);
      }

      if (sim.activeTool) {
        const isFirstSwap = sim.swapFirstId === b.id;
        const isHover = sim.hoverBallId === b.id;
        if (isFirstSwap || isHover) {
          c2d.save();
          const pulse = 3 + Math.sin(now / 90) * 2;
          c2d.strokeStyle = isFirstSwap ? "#fde047" : sim.activeTool === "hammer" ? "#fb7185" : "#38bdf8";
          c2d.lineWidth = isFirstSwap ? 4 : 3;
          c2d.setLineDash(isFirstSwap ? [] : [6, 4]);
          c2d.beginPath();
          c2d.arc(b.x, b.y, b.r + pulse, 0, Math.PI * 2);
          c2d.stroke();
          if (isFirstSwap) {
            c2d.fillStyle = "#fde047";
            c2d.beginPath();
            c2d.arc(b.x, b.y - b.r - 4, 11, 0, Math.PI * 2);
            c2d.fill();
            c2d.fillStyle = "#111";
            c2d.font = "900 12px system-ui, sans-serif";
            c2d.textAlign = "center";
            c2d.textBaseline = "middle";
            c2d.fillText("1", b.x, b.y - b.r - 3.5);
          }
          c2d.restore();
        }
      }
    }

    // 换位 / 磁铁光束特效
    for (const bm of sim.beams) {
      c2d.save();
      c2d.globalAlpha = bm.life;
      c2d.strokeStyle = bm.color;
      c2d.shadowColor = bm.color;
      c2d.shadowBlur = 14;
      c2d.lineWidth = 5 * bm.life;
      c2d.beginPath();
      c2d.moveTo(bm.x1, bm.y1);
      c2d.lineTo(bm.x2, bm.y2);
      c2d.stroke();
      c2d.restore();
    }

    // 合成光环
    for (const rg of sim.rings) {
      c2d.save();
      c2d.globalAlpha = rg.life;
      c2d.strokeStyle = rg.color;
      c2d.lineWidth = 4;
      c2d.beginPath();
      c2d.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
      c2d.stroke();
      c2d.restore();
    }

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
      c2d.globalAlpha = Math.max(0, f.life);
      c2d.font = `900 ${f.size}px system-ui, sans-serif`;
      c2d.textAlign = "center";
      c2d.strokeStyle = "rgba(0,0,0,0.88)";
      c2d.lineWidth = 3.2;
      c2d.strokeText(f.txt, f.x, f.y);
      c2d.fillStyle = f.color;
      c2d.fillText(f.txt, f.x, f.y);
      c2d.restore();
    }

    c2d.restore();
    requestAnimationFrame(step);
  };

  requestAnimationFrame(step);
}

function drawRainbowOrb(c2d, x, y, r, now) {
  c2d.save();
  const hue = (now / 12) % 360;
  c2d.shadowColor = `hsl(${hue}, 95%, 65%)`;
  c2d.shadowBlur = 18;
  const g = c2d.createRadialGradient(x - r * 0.25, y - r * 0.25, 2, x, y, r);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.35, `hsl(${hue}, 95%, 68%)`);
  g.addColorStop(0.7, `hsl(${(hue + 110) % 360}, 92%, 58%)`);
  g.addColorStop(1, `hsl(${(hue + 220) % 360}, 90%, 48%)`);
  c2d.fillStyle = g;
  c2d.beginPath();
  c2d.arc(x, y, r, 0, Math.PI * 2);
  c2d.fill();

  c2d.lineWidth = 3;
  c2d.strokeStyle = "#ffffff";
  c2d.stroke();

  c2d.shadowBlur = 0;
  c2d.font = `${Math.round(r * 0.95)}px system-ui, sans-serif`;
  c2d.textAlign = "center";
  c2d.textBaseline = "middle";
  c2d.fillText("🌈", x, y + 1);
  c2d.restore();
}

function drawOrb(c2d, x, y, r, tier, img) {
  const def = SUIKA_TIERS[tier] || SUIKA_TIERS[0];
  c2d.save();
  c2d.beginPath();
  c2d.arc(x, y, r, 0, Math.PI * 2);
  c2d.fillStyle = def.color;
  c2d.fill();

  if (img && img.complete && img.naturalWidth > 0) {
    c2d.save();
    c2d.beginPath();
    c2d.arc(x, y, Math.max(2, r - 3.2), 0, Math.PI * 2);
    c2d.clip();
    c2d.drawImage(img, x - r + 2, y - r + 2, (r - 2) * 2, (r - 2) * 2);
    c2d.restore();
  }

  c2d.lineWidth = tier >= 8 ? 3.5 : 2.5;
  c2d.strokeStyle = def.ring;
  c2d.beginPath();
  c2d.arc(x, y, r - 1, 0, Math.PI * 2);
  c2d.stroke();

  // 右下角阶数徽章（一眼分辨两个球是不是同一阶！）
  const br = Math.min(11, Math.max(7.5, r * 0.28));
  const bx = x + r * 0.52;
  const by = y + r * 0.52;
  c2d.fillStyle = "rgba(7, 11, 21, 0.88)";
  c2d.beginPath();
  c2d.arc(bx, by, br, 0, Math.PI * 2);
  c2d.fill();
  c2d.strokeStyle = def.color;
  c2d.lineWidth = 1.5;
  c2d.stroke();
  c2d.fillStyle = "#fff";
  c2d.font = `900 ${Math.round(br * 1.1)}px system-ui, sans-serif`;
  c2d.textAlign = "center";
  c2d.textBaseline = "middle";
  c2d.fillText(String(tier + 1), bx, by + 0.5);
  c2d.restore();
}
