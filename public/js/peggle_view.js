// V2.6 《大都会物理弹珠台（Curio Peggle）》60fps Canvas 物理弹射引擎 + 断点续玩存档
// 8 大关卡 + 无尽大师赛 + 3 种高阶物理机关（铁壁挡板 / 时空虫洞传送门 / 黑洞引力旋涡）+ 3 颗霓虹绿钉核爆特技 + 屏幕震动 + 末钉慢镜头 + 彩虹狂热！
import { apiGet, apiPost } from "./api.js";
import { clearArcadeCheckpoint, loadArcadeCheckpoint, saveArcadeCheckpoint } from "./arcade_save.js";
import { openArcadePosterModal } from "./arcade_share.js";
import {
  isSfxEnabled,
  playFeverFanfare,
  playFreeBall,
  playPegBounce,
  playPegLaunch,
  playPegPowerup,
  toggleSfx,
} from "./duel_sfx.js";
import { deptLabel, esc, sizeBadge, yearLabel } from "./i18n.js";

const W = 760;
const H = 560;
const CANNON_X = W / 2;
const CANNON_Y = 34;
const BALL_R = 8.5;
const LAUNCH_SPEED = 11.4;
const GRAVITY = 0.21;
const RESTITUTION = 0.79;
const SUBSTEPS = 4;

const POWER_ICONS = {
  multiball: "🫧",
  shockwave: "🎻",
  super_guide: "🐈",
  pierce_blade: "⚔️",
};
const PG_MAX_DUST_BUYS = 3;
const PEGGLE_PROPS = [
  { id: "extra_balls", icon: "⚪", cost: 30, zh: "备用加球 +2", en: "+2 Extra Balls", tip_zh: "立即追加 2 颗金弹珠，绝境翻盘神器", tip_en: "Add 2 golden balls immediately" },
  { id: "super_scope", icon: "🎯", cost: 20, zh: "超级瞄准镜", en: "Super Scope", tip_zh: "本关永久开启超长反弹预测线 + 橙钉高亮（已有则送2回合磁吸）", tip_en: "Permanent bounce guide + orange highlight (or +2 Magnet turns)" },
  { id: "remote_green", icon: "🌈", cost: 25, zh: "远程爆绿钉", en: "Detonate Green", tip_zh: "从天降翡翠光柱远程引爆 1 颗绿钉（无绿钉则震碎密集橙钉区）", tip_en: "Remotely trigger 1 Green Peg power (or blast orange cluster)" },
];

let pgMeta = {
  loaded: false,
  stages: [],
  powers: [],
  powerHints: {},
  stats: null,
  selectedStage: 1,
  selectedPower: "multiball",
};

let activeLoopId = 0;
let skipSaveLoopId = 0;

function loadArtifactImages(artifacts) {
  const map = new Map();
  for (const a of artifacts || []) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = a.img_url || `/api/img/${a.iid}`;
    map.set(a.iid, img);
  }
  return map;
}

/**
 * 为 8 座博物馆关卡 + 无尽大师赛生成几何棋盘 + 物理机关（铁壁挡板 / 时空传送门 / 引力黑洞）
 */
function buildStageLayout(stageDef, artifacts) {
  const pts = [];
  const bumpers = [];
  const portals = [];
  let vortex = null;

  const addPt = (x, y, opts = {}) => {
    if (x < 50 || x > W - 50 || y < 110 || y > H - 78) return;
    if (pts.some((p) => Math.hypot(p.x - x, p.y - y) < 33)) return;
    pts.push({
      x,
      y,
      baseX: x,
      baseY: y,
      r: 13.5,
      moveAmp: opts.moveAmp || 0,
      moveSpeed: opts.moveSpeed || 0,
      movePhase: opts.movePhase || 0,
    });
  };

  const id = stageDef.id;
  if (id === "egypt_pyramid") {
    for (let row = 0; row < 7; row++) {
      const cols = row + 3;
      const y = 138 + row * 48;
      const x0 = W / 2 - ((cols - 1) * 58) / 2;
      for (let c = 0; c < cols; c++) addPt(x0 + c * 58, y);
    }
    for (let r = 0; r < 3; r++) {
      addPt(86, 175 + r * 72);
      addPt(W - 86, 175 + r * 72);
    }
  } else if (id === "greco_amphitheater") {
    const arcs = [
      { rad: 120, n: 8, cy: 165 },
      { rad: 205, n: 13, cy: 165 },
      { rad: 290, n: 17, cy: 165 },
    ];
    for (const a of arcs) {
      for (let i = 0; i < a.n; i++) {
        const ang = 0.14 * Math.PI + (0.72 * Math.PI * i) / (a.n - 1);
        addPt(W / 2 + Math.cos(ang) * a.rad, a.cy + Math.sin(ang) * a.rad);
      }
    }
    addPt(W / 2, 195);
    addPt(W / 2 - 48, 225);
    addPt(W / 2 + 48, 225);
  } else if (id === "silk_road_towers") {
    for (let row = 0; row < 6; row++) {
      const y = 138 + row * 54;
      addPt(108, y);
      addPt(162, y + (row % 2 ? 12 : 0));
      addPt(216, y);
      addPt(W - 108, y);
      addPt(W - 162, y + (row % 2 ? 12 : 0));
      addPt(W - 216, y);
    }
    const diamond = [
      [0, -105], [-55, -52], [55, -52], [-100, 0], [0, 0], [100, 0],
      [-55, 52], [55, 52], [0, 105], [0, 160],
    ];
    for (const [dx, dy] of diamond) addPt(W / 2 + dx, 275 + dy);
  } else if (id === "euro_windmill") {
    for (let i = 0; i < 11; i++) {
      const ang = Math.PI + (Math.PI * i) / 10;
      addPt(W / 2 + Math.cos(ang) * 265, 255 + Math.sin(ang) * 120);
    }
    for (let i = 0; i < 6; i++) {
      addPt(185 + i * 78, 285, { moveAmp: 64, moveSpeed: 1.65, movePhase: 0 });
    }
    for (let row = 0; row < 3; row++) {
      const cols = row === 1 ? 8 : 7;
      const y = 345 + row * 48;
      const x0 = W / 2 - ((cols - 1) * 66) / 2;
      for (let c = 0; c < cols; c++) addPt(x0 + c * 66, y);
    }
  } else if (id === "met_midnight_dome") {
    // 第 5 关：铁壁挡板 + 双层移动护盾
    bumpers.push(
      { x: 195, y: 245, w: 96, h: 16, angle: 0.28 },
      { x: W - 195, y: 245, w: 96, h: 16, angle: -0.28 }
    );
    for (let i = 0; i < 12; i++) {
      const ang = (Math.PI * 2 * i) / 12;
      addPt(W / 2 + Math.cos(ang) * 102, 285 + Math.sin(ang) * 92);
    }
    for (let i = 0; i < 5; i++) {
      addPt(210 + i * 85, 160, { moveAmp: 74, moveSpeed: 1.9, movePhase: 0 });
      addPt(210 + i * 85, 410, { moveAmp: 74, moveSpeed: 1.9, movePhase: Math.PI });
    }
    for (let r = 0; r < 5; r++) {
      addPt(86, 165 + r * 62);
      addPt(136, 195 + r * 58);
      addPt(W - 86, 165 + r * 62);
      addPt(W - 136, 195 + r * 58);
    }
    addPt(W / 2, 285);
    addPt(W / 2 - 44, 285);
    addPt(W / 2 + 44, 285);
  } else if (id === "portal_vault") {
    // 第 6 关：双子虫洞传送门（左蓝门 <-> 右下橙门）+ 死角密室橙钉
    portals.push(
      { x: 145, y: 205, r: 22, color: "#38bdf8", label: "A", pairIdx: 1 },
      { x: W - 145, y: 345, r: 22, color: "#fb923c", label: "B", pairIdx: 0 }
    );
    bumpers.push({ x: W / 2, y: 255, w: 120, h: 16, angle: 0 });
    for (let row = 0; row < 6; row++) {
      const y = 138 + row * 56;
      const cols = row % 2 === 0 ? 9 : 8;
      const x0 = W / 2 - ((cols - 1) * 68) / 2;
      for (let c = 0; c < cols; c++) {
        const px = x0 + c * 68;
        if (portals.some((po) => Math.hypot(px - po.x, y - po.y) < 52)) continue;
        if (Math.abs(px - W / 2) < 76 && Math.abs(y - 255) < 34) continue;
        addPt(px, y, row === 1 ? { moveAmp: 46, moveSpeed: 1.7, movePhase: c * 0.4 } : {});
      }
    }
  } else if (id === "gravity_vortex") {
    // 第 7 关：中央黑洞引力旋涡（弯曲弹道）+ 同心星环钉
    vortex = { x: W / 2, y: 280, r: 30, pullR: 185, strength: 0.42 };
    bumpers.push(
      { x: 160, y: 175, w: 84, h: 15, angle: 0.45 },
      { x: W - 160, y: 175, w: 84, h: 15, angle: -0.45 }
    );
    for (const ring of [{ rad: 96, n: 10 }, { rad: 168, n: 16 }, { rad: 240, n: 20 }]) {
      for (let i = 0; i < ring.n; i++) {
        const ang = (Math.PI * 2 * i) / ring.n;
        addPt(W / 2 + Math.cos(ang) * ring.rad, 280 + Math.sin(ang) * (ring.rad * 0.78));
      }
    }
  } else {
    // 第 8 关 & 无尽模式：馆长修罗场（铁壁 + 传送门 + 移动护盾全上阵！）
    const speedBoost = stageDef.stage > 8 ? 1 + Math.min(0.8, (stageDef.stage - 8) * 0.14) : 1;
    bumpers.push(
      { x: 225, y: 225, w: 92, h: 15, angle: 0.32 },
      { x: W - 225, y: 225, w: 92, h: 15, angle: -0.32 },
      { x: W / 2, y: 370, w: 108, h: 15, angle: 0 }
    );
    portals.push(
      { x: 112, y: 310, r: 21, color: "#38bdf8", label: "A", pairIdx: 1 },
      { x: W - 112, y: 170, r: 21, color: "#fb923c", label: "B", pairIdx: 0 }
    );
    if (stageDef.vortex) {
      vortex = { x: W / 2, y: 280, r: 26, pullR: 165, strength: 0.36 };
    }
    for (let row = 0; row < 7; row++) {
      const y = 128 + row * 52;
      const cols = row % 2 === 0 ? 10 : 9;
      const x0 = W / 2 - ((cols - 1) * 64) / 2;
      for (let c = 0; c < cols; c++) {
        const px = x0 + c * 64;
        if (portals.some((po) => Math.hypot(px - po.x, y - po.y) < 48)) continue;
        if (bumpers.some((bm) => Math.abs(px - bm.x) < bm.w / 2 + 20 && Math.abs(y - bm.y) < 28)) continue;
        if (vortex && Math.hypot(px - vortex.x, y - vortex.y) < 58) continue;
        addPt(px, y, row === 2 || row === 4 ? { moveAmp: 52, moveSpeed: 1.95 * speedBoost, movePhase: row * 1.6 } : {});
      }
    }
  }

  // 随机分配橙钉 + 3 颗显眼绿钉 + 1 颗紫暴击钉，其余为蓝钉
  const idxArr = pts.map((_, i) => i);
  for (let i = idxArr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [idxArr[i], idxArr[j]] = [idxArr[j], idxArr[i]];
  }
  const orangeTarget = Math.min(stageDef.orange_count, Math.max(8, pts.length - 6));
  const orangeSet = new Set(idxArr.slice(0, orangeTarget));
  const greenSet = new Set(idxArr.slice(orangeTarget, orangeTarget + 3)); // 3 颗绿钉，确保每关必爽触发！
  const purpleIdx = idxArr[orangeTarget + 3] ?? -1;

  const pegs = pts.map((p, idx) => {
    const kind = orangeSet.has(idx)
      ? "orange"
      : greenSet.has(idx)
        ? "green"
        : idx === purpleIdx
          ? "purple"
          : "blue";
    const art = artifacts[idx % Math.max(1, artifacts.length)] || null;
    return {
      ...p,
      idx,
      kind,
      r: kind === "orange" || kind === "purple" || kind === "green" ? 15.5 : 13.5,
      hit: false,
      cleared: false,
      hitAnim: 0,
      artifact: art,
    };
  });

  return { pegs, bumpers, portals, vortex };
}

function getFeverMultiplier(orangeCleared, orangeTotal) {
  const pct = orangeTotal ? orangeCleared / orangeTotal : 0;
  if (pct >= 0.9) return 10;
  if (pct >= 0.72) return 5;
  if (pct >= 0.5) return 3;
  if (pct >= 0.25) return 2;
  return 1;
}

/**
 * 计算与旋转矩形铁壁挡板的真实弹性碰撞
 */
function collideBumper(b, bm) {
  const cos = Math.cos(-bm.angle);
  const sin = Math.sin(-bm.angle);
  const rx = b.x - bm.x;
  const ry = b.y - bm.y;
  const lx = rx * cos - ry * sin;
  const ly = rx * sin + ry * cos;

  const hw = bm.w / 2;
  const hh = bm.h / 2;
  const cx = Math.max(-hw, Math.min(hw, lx));
  const cy = Math.max(-hh, Math.min(hh, ly));
  const dx = lx - cx;
  const dy = ly - cy;
  const distSq = dx * dx + dy * dy;
  if (distSq >= BALL_R * BALL_R) return false;

  const dist = Math.sqrt(distSq) || 0.001;
  const lnx = dx / dist;
  const lny = dy / dist;
  const overlap = BALL_R - dist;

  // 转回世界坐标系法线
  const wcos = Math.cos(bm.angle);
  const wsin = Math.sin(bm.angle);
  const nx = lnx * wcos - lny * wsin;
  const ny = lnx * wsin + lny * wcos;

  b.x += nx * overlap;
  b.y += ny * overlap;
  const dot = b.vx * nx + b.vy * ny;
  if (dot < 0) {
    // 铁壁挡板自带 0.96 高弹力反弹！
    b.vx = (b.vx - 2 * dot * nx) * 0.96;
    b.vy = (b.vy - 2 * dot * ny) * 0.96;
  }
  return true;
}

function computeAimPoints(angle, pegs, extended = false) {
  const out = [];
  let x = CANNON_X + Math.cos(angle) * 26;
  let y = CANNON_Y + Math.sin(angle) * 26;
  let vx = Math.cos(angle) * LAUNCH_SPEED;
  let vy = Math.sin(angle) * LAUNCH_SPEED;
  const maxSteps = extended ? 115 : 58;
  let bounced = false;

  for (let s = 0; s < maxSteps; s++) {
    vy += GRAVITY;
    x += vx;
    y += vy;
    if (x < BALL_R + 12) { x = BALL_R + 12; vx = Math.abs(vx) * 0.9; }
    if (x > W - BALL_R - 12) { x = W - BALL_R - 12; vx = -Math.abs(vx) * 0.9; }
    if (s % 2 === 0) out.push({ x, y, afterBounce: bounced });

    if (!bounced) {
      for (const p of pegs) {
        if (p.cleared) continue;
        const dx = x - p.x;
        const dy = y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= p.r + BALL_R) {
          bounced = true;
          const nx = dx / (dist || 1);
          const ny = dy / (dist || 1);
          const dot = vx * nx + vy * ny;
          vx = (vx - 2 * dot * nx) * RESTITUTION;
          vy = (vy - 2 * dot * ny) * RESTITUTION;
          x = p.x + nx * (p.r + BALL_R + 1);
          y = p.y + ny * (p.r + BALL_R + 1);
          if (!extended) return out;
          break;
        }
      }
    }
    if (y > H - 40) break;
  }
  return out;
}

export async function renderPeggleView(root, ctx, opts = {}) {
  const zh = ctx.lang === "zh";
  const uid = ctx.profile?.id || "";
  activeLoopId++;

  if (opts.forceNew) clearArcadeCheckpoint(uid, "peggle");
  const saved = !opts.forceNew ? loadArcadeCheckpoint(uid, "peggle") : null;
  const hasSavedBoard = Boolean(
    saved &&
    saved.stageToken &&
    saved.stageDef &&
    Array.isArray(saved.pegs) &&
    saved.pegs.length > 0 &&
    Number(saved.ballsLeft) > 0
  );

  // 支持通过直达链接指定关卡与绿钉特技（如 /arcade/peggle?stage=5&power=shockwave）
  const reqStage = Number(opts.stage);
  const hasReqStage = Number.isInteger(reqStage) && reqStage >= 1 && reqStage <= 99;
  const reqPower = typeof opts.power === "string" && ["multiball", "shockwave", "super_guide", "pierce_blade"].includes(opts.power)
    ? opts.power
    : "";
  const explicitOverride = Boolean(
    (hasReqStage && (!hasSavedBoard || Number(saved.stageDef.stage) !== reqStage)) ||
    (reqPower && (!hasSavedBoard || saved.powerId !== reqPower))
  );
  if (hasReqStage) pgMeta.selectedStage = reqStage;
  if (reqPower) pgMeta.selectedPower = reqPower;

  const willAutoResume = hasSavedBoard && !opts.skipAutoResume && !explicitOverride;

  if (willAutoResume) {
    pgMeta.selectedStage = Number(saved.stageDef.stage) || 1;
    if (saved.powerId) pgMeta.selectedPower = saved.powerId;
  }

  if (!pgMeta.loaded) {
    root.innerHTML = `<div class="panel" style="text-align:center;padding:30px;color:var(--muted)">🎱 ${zh ? "正在布置大都会物理弹珠台…" : "Loading Curio Peggle…"}</div>`;
    const res = await apiGet(`/api/v1/peggle?stage=${pgMeta.selectedStage}`);
    if (!res.ok) {
      root.innerHTML = `<div class="panel" style="color:#fca5a5">${esc(res.data.error || "Failed to load Peggle")}</div>`;
      return;
    }
    pgMeta.loaded = true;
    pgMeta.stages = res.data.stages || [];
    pgMeta.powers = res.data.powers || [];
    pgMeta.powerHints = res.data.power_hints || {};
    pgMeta.stats = res.data.stats;
    if (res.data.profile) ctx.setProfile(res.data.profile);
  }

  const st = pgMeta.stats || ctx.profile.peggle || {};
  const isEndless = pgMeta.selectedStage > pgMeta.stages.length;
  const activeStage = isEndless
    ? {
        stage: pgMeta.selectedStage,
        icon: "🌌",
        name_zh: `无尽第 ${pgMeta.selectedStage} 关 · 传说大师台`,
        name_en: `Endless Stage ${pgMeta.selectedStage}`,
        desc_zh: `🌌 铁壁挡板 + 虫洞传送门 + 加速护盾全开！冲刺全服高分纪录！`,
        desc_en: `🌌 Endless Master Table!`,
        orange_count: Math.min(30, 23 + (pgMeta.selectedStage - 8)),
        balls: 10,
      }
    : (pgMeta.stages.find((s) => s.stage === pgMeta.selectedStage) || pgMeta.stages[0]);

  const endlessUnlocked = (st.best_stage || 0) >= 8 || isEndless;

  root.innerHTML = `
    <div class="pg-shell">
      <div class="pg-top-strip">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <h2 style="margin:0;font-size:20px;color:var(--gold)">🎱 ${zh ? "大都会物理弹珠台 · Curio Peggle" : "Curio Peggle · Museum Pinball"}</h2>
            <span class="badge" style="background:rgba(249,115,22,.22);color:#fdba74">${zh ? "8 大关卡 + 无尽大师赛" : "8 Stages + Endless"}</span>
          </div>
          <div style="font-size:12px;color:var(--muted);margin-top:3px">
            ${zh
              ? "先瞄准发绿光带图标的 🟢 绿钉引爆超爽特技 → 清光全部 🟠 橙色镇馆钉即触发【🌈 彩虹狂热通关】！第 5~8 关含铁壁/传送门/黑洞旋涡！"
              : "Hit glowing 🟢 Green Pegs to unleash Powers, clear all 🟠 Orange Relic Pegs for EXTREME FEVER! Stages 5–8 feature Bumpers, Portals & Gravity Vortex!"}
          </div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <span class="badge" style="background:rgba(245,197,66,.16);color:var(--gold)">🏆 ${zh ? `最高分 ${(st.best_score || 0).toLocaleString()}` : `Best ${(st.best_score || 0).toLocaleString()}`}</span>
          <span class="badge" style="background:rgba(34,197,94,.16);color:#86efac">✨ ${zh ? `今日金粉 ${st.daily_dust || 0}/${st.daily_dust_cap || 120}` : `Dust ${st.daily_dust || 0}/${st.daily_dust_cap || 120}`}</span>
          <button class="chip-btn" id="btnPgSfx">${isSfxEnabled() ? (zh ? "🔊 音效" : "🔊 SFX") : (zh ? "🔇 静音" : "🔇 Mute")}</button>
        </div>
      </div>

      <div class="pg-layout">
        <div class="pg-side">
          <div class="panel" style="padding:10px;margin-bottom:10px">
            <div style="font-size:12px;font-weight:900;color:var(--gold);margin-bottom:6px">🏛️ ${zh ? "选择展馆关卡（共 8 关 + 无尽）" : "Select Stage (8 + Endless)"}</div>
            <div style="display:flex;flex-direction:column;gap:5px;max-height:290px;overflow:auto;padding-right:2px">
              ${pgMeta.stages.map((s) => {
                const cleared = (st.best_stage || 0) >= s.stage;
                const isSel = s.stage === pgMeta.selectedStage;
                return `
                  <button class="pg-stage-btn ${isSel ? "active" : ""}" data-pg-stage="${s.stage}">
                    <div style="display:flex;justify-content:space-between;align-items:center">
                      <span style="font-weight:900;font-size:12px">${s.icon} ${esc(zh ? s.name_zh : s.name_en)}</span>
                      <span style="font-size:10.5px;color:${cleared ? "#86efac" : "var(--muted)"}">${cleared ? "✅" : `${s.orange_count}🟠`}</span>
                    </div>
                    ${s.milestone_zh ? `<div style="font-size:10px;color:#fde047;margin-top:2px">🎁 ${esc(zh ? s.milestone_zh : s.milestone_en)}</div>` : ""}
                  </button>`;
              }).join("")}
              ${endlessUnlocked ? `
                <button class="pg-stage-btn ${isEndless ? "active" : ""}" data-pg-stage="${Math.max(9, (st.best_stage || 8) + 1)}">
                  <div style="display:flex;justify-content:space-between;align-items:center">
                    <span style="font-weight:900;font-size:12px;color:#d8b4fe">🌌 ${zh ? `无尽第 ${Math.max(9, (st.best_stage || 8) + 1)} 关` : `Endless Stage ${Math.max(9, (st.best_stage || 8) + 1)}`}</span>
                    <span style="font-size:10.5px;color:#d8b4fe">∞</span>
                  </div>
                </button>` : ""}
            </div>
          </div>

          <div class="panel" style="padding:10px;margin-bottom:10px">
            <div style="font-size:12px;font-weight:900;color:#4ade80;margin-bottom:6px">🟢 ${zh ? "选择绿钉核爆特技（撞中绿钉触发！）" : "Choose 🟢 Green Peg Power"}</div>
            <div style="display:flex;flex-direction:column;gap:5px">
              ${pgMeta.powers.map((pw) => {
                const isSel = pw.id === pgMeta.selectedPower;
                return `
                  <button class="pg-power-btn ${isSel ? "active" : ""}" data-pg-power="${pw.id}">
                    <div style="font-weight:900;font-size:12px">${pw.icon} ${esc(zh ? pw.name_zh : pw.name_en)}</div>
                    <div style="font-size:10.5px;color:#cbd5e1;margin-top:2px;line-height:1.3">${esc(zh ? pw.desc_zh : pw.desc_en)}</div>
                  </button>`;
              }).join("")}
            </div>
          </div>

          <button class="btn" id="btnPgStart" style="width:100%;padding:11px;font-size:14px">
            🚀 ${zh ? `开玩 / 重开：第 ${activeStage?.stage || 1} 关` : `Start Stage ${activeStage?.stage || 1}`}
          </button>
        </div>

        <div class="pg-stage-wrap">
          <div class="pg-hud-bar">
            <div class="pg-hud-pill orange">🟠 ${zh ? "剩余橙钉" : "Orange"}: <strong id="pgOrangeLeft">${activeStage?.orange_count || 12}</strong></div>
            <div class="pg-hud-pill blue">⚪ ${zh ? "剩余弹珠" : "Balls"}: <strong id="pgBallsLeft">${activeStage?.balls || 10}</strong></div>
            <div class="pg-hud-pill gold">⭐ ${zh ? "本局得分" : "Score"}: <strong id="pgScore">0</strong></div>
            <div class="pg-hud-pill purple" id="pgPowerStatusPill">🔥 ${zh ? "倍率" : "Fever"}: <strong id="pgMult">×1</strong></div>
          </div>

          <div class="pg-canvas-box" id="pgCanvasBox">
            <canvas id="pgCanvas" width="${W}" height="${H}"></canvas>
            <div class="pg-overlay" id="pgOverlay">
              <div class="pg-overlay-card">
                <div style="font-size:38px">${activeStage?.icon || "🎱"}</div>
                <h3 style="margin:6px 0;color:var(--gold)">${esc(zh ? activeStage?.name_zh : activeStage?.name_en)}</h3>
                <p style="font-size:13px;color:#cbd5e1;margin:0 0 12px;max-width:390px">${esc(zh ? activeStage?.desc_zh : activeStage?.desc_en)}</p>
                <div style="display:flex;gap:6px;justify-content:center;flex-wrap:wrap;font-size:11px;color:#e2e8f0;margin-bottom:14px">
                  <span class="badge" style="background:rgba(249,115,22,.28);color:#fdba74">🟠 清光橙钉通关</span>
                  <span class="badge" style="background:rgba(34,197,94,.28);color:#86efac">🟢 撞 3 颗绿钉放特技 (${POWER_ICONS[pgMeta.selectedPower] || "⚡"})</span>
                  <span class="badge" style="background:rgba(192,132,252,.25);color:#e9d5ff">🟣 暴击 ×3</span>
                  <span class="badge" style="background:rgba(59,130,246,.25);color:#93c5fd">🧺 进桶免费 +1 球</span>
                </div>
                <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
                  <button class="btn" id="btnPgOverlayStart" style="padding:11px 28px;font-size:15px">🎱 ${zh ? "开始发射！" : "START LAUNCH!"}</button>
                  ${hasSavedBoard && opts.skipAutoResume ? `<button class="btn sec" id="btnPgResumeSaved" style="padding:11px 18px;font-size:14px">▶️ ${zh ? `回到第 ${saved.stageDef.stage} 关续玩` : `Resume Stage ${saved.stageDef.stage}`}</button>` : ""}
                </div>
              </div>
            </div>
          </div>

          <div class="surv-prop-strip" id="pgPropStrip" style="display:none">
            <div class="arc-prop-grid3" id="pgPropGrid" style="flex:1"></div>
            <div class="surv-prop-meta" id="pgPropMeta"></div>
          </div>

          <div class="pg-hover-bar" id="pgHoverBar">
            💡 ${zh
              ? `当前装备绿钉特技：${POWER_ICONS[pgMeta.selectedPower]}【${esc(pgMeta.powers.find((x) => x.id === pgMeta.selectedPower)?.name_zh || "")}】— 优先打棋盘上发绿光带图标的 🟢 绿钉立刻引爆！`
              : `Equipped Green Peg Power: ${POWER_ICONS[pgMeta.selectedPower]} — Hit the glowing 🟢 Green Pegs to trigger!`}
          </div>
        </div>
      </div>
    </div>
  `;

  root.querySelector("#btnPgSfx").onclick = () => {
    toggleSfx();
    const b = root.querySelector("#btnPgSfx");
    if (b) b.textContent = isSfxEnabled() ? (zh ? "🔊 音效" : "🔊 SFX") : (zh ? "🔇 静音" : "🔇 Mute");
  };
  root.querySelectorAll("[data-pg-stage]").forEach((btn) => {
    btn.onclick = () => {
      pgMeta.selectedStage = Number(btn.dataset.pgStage);
      renderPeggleView(root, ctx, { skipAutoResume: true });
    };
  });
  root.querySelectorAll("[data-pg-power]").forEach((btn) => {
    btn.onclick = () => {
      pgMeta.selectedPower = btn.dataset.pgPower;
      renderPeggleView(root, ctx, { skipAutoResume: true });
    };
  });
  const resumeSavedBtn = root.querySelector("#btnPgResumeSaved");
  if (resumeSavedBtn) {
    resumeSavedBtn.onclick = () => renderPeggleView(root, ctx);
  }

  const launchStage = async () => {
    const startBtn = root.querySelector("#btnPgStart");
    const ovBtn = root.querySelector("#btnPgOverlayStart");
    if (startBtn) startBtn.disabled = true;
    if (ovBtn) ovBtn.disabled = true;

    skipSaveLoopId = activeLoopId;
    clearArcadeCheckpoint(uid, "peggle");

    const useTrial = Boolean(opts?.challengeTrial);
    if (opts) opts.challengeTrial = false;
    const res = await apiPost("/api/v1/peggle", {
      action: "start_stage",
      stage: pgMeta.selectedStage,
      power_id: pgMeta.selectedPower,
      challenge_trial: useTrial,
    });
    if (startBtn) startBtn.disabled = false;
    if (!res.ok) {
      if (ovBtn) ovBtn.disabled = false;
      return ctx.toast(res.data.error || "Cannot start stage");
    }

    const overlay = root.querySelector("#pgOverlay");
    if (overlay) overlay.style.display = "none";

    startPeggleEngine({
      root,
      ctx,
      zh,
      uid,
      stageDef: res.data.stage,
      stageToken: res.data.stage_token,
      powerId: res.data.power_id,
      artifacts: res.data.artifacts || [],
    });
  };

  root.querySelector("#btnPgStart").onclick = launchStage;
  root.querySelector("#btnPgOverlayStart").onclick = launchStage;

  // 若存在未打完的断点进度，免点开始直接无缝恢复棋盘！
  if (willAutoResume) {
    const overlay = root.querySelector("#pgOverlay");
    if (overlay) overlay.style.display = "none";
    startPeggleEngine({
      root,
      ctx,
      zh,
      uid,
      stageDef: saved.stageDef,
      stageToken: saved.stageToken,
      powerId: saved.powerId || pgMeta.selectedPower,
      artifacts: saved.artifacts || [],
      savedState: saved,
    });
    ctx.toast(
      zh
        ? `🎱 已续玩上次第 ${saved.stageDef.stage} 关弹珠台（余 ${saved.ballsLeft} 球 · ${(saved.score || 0).toLocaleString()} 分）`
        : `🎱 Resumed Stage ${saved.stageDef.stage} (${saved.ballsLeft} balls left)`
    );
  }
}

function startPeggleEngine({ root, ctx, zh, uid, stageDef, stageToken, powerId, artifacts, savedState = null }) {
  const canvas = root.querySelector("#pgCanvas");
  if (!canvas) return;
  const c2d = canvas.getContext("2d");
  const loopToken = ++activeLoopId;

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  c2d.setTransform(dpr, 0, 0, dpr, 0, 0);

  const imgMap = loadArtifactImages(artifacts);
  const artByIid = new Map((artifacts || []).map((a) => [a.iid, a]));
  const built = buildStageLayout(stageDef, artifacts);
  const { bumpers, portals, vortex } = built;
  const pegs = savedState && Array.isArray(savedState.pegs) && savedState.pegs.length
    ? savedState.pegs.map((p, i) => ({
        x: Number(p.x) || 0,
        y: Number(p.y) || 0,
        baseX: Number(p.baseX ?? p.x) || 0,
        baseY: Number(p.baseY ?? p.y) || 0,
        r: Number(p.r) || 13.5,
        moveAmp: Number(p.moveAmp) || 0,
        moveSpeed: Number(p.moveSpeed) || 0,
        movePhase: Number(p.movePhase) || 0,
        idx: Number(p.idx ?? i),
        kind: p.kind || "blue",
        hit: false,
        cleared: Boolean(p.cleared),
        hitAnim: 0,
        artifact: (p.iid && artByIid.get(p.iid)) || artifacts[i % Math.max(1, artifacts.length)] || null,
      }))
    : built.pegs;

  const orangeTotal = pegs.filter((p) => p.kind === "orange").length;
  const initialOrangeCleared = pegs.filter((p) => p.kind === "orange" && p.cleared).length;
  const powerIcon = POWER_ICONS[powerId] || "⚡";

  const sim = {
    startedAt: Date.now(),
    aimAngle: Math.PI / 2,
    ballsLeft: savedState ? Math.max(1, Number(savedState.ballsLeft) || 1) : (stageDef.balls || 10),
    balls: [],
    particles: [],
    floatTexts: [],
    shockwaves: [],
    score: savedState ? Math.max(0, Number(savedState.score) || 0) : 0,
    turnScore: 0,
    turnHits: 0,
    orangeCleared: savedState ? Math.max(initialOrangeCleared, Number(savedState.orangeCleared) || 0) : 0,
    bucketX: savedState ? Math.max(80, Math.min(W - 80, Number(savedState.bucketX) || W / 2)) : W / 2,
    bucketDir: 1,
    bucketW: stageDef.stage >= 6 ? 98 : 112,
    time: 0,
    shake: 0,
    bannerText: "",
    bannerTimer: 0,
    fever: false,
    feverFireworkTicks: 0,
    finished: false,
    settlingApi: false,
    // 绿钉特技持久状态：确保绝对明显、绝不浪费！
    pierceActive: false,
    pierceNextShots: savedState ? Math.max(0, Number(savedState.pierceNextShots) || 0) : 0,
    magnetTurns: savedState ? Math.max(0, Number(savedState.magnetTurns) || 0) : 0,
    superGuideActive: savedState ? Boolean(savedState.superGuideActive || powerId === "super_guide") : powerId === "super_guide",
    scopeHighlight: savedState ? Boolean(savedState.scopeHighlight) : false,
    props: savedState?.props
      ? {
          extra_balls: Number.isFinite(Number(savedState.props.extra_balls)) ? Math.max(0, Number(savedState.props.extra_balls)) : 1,
          super_scope: Number.isFinite(Number(savedState.props.super_scope)) ? Math.max(0, Number(savedState.props.super_scope)) : 1,
          remote_green: Number.isFinite(Number(savedState.props.remote_green)) ? Math.max(0, Number(savedState.props.remote_green)) : 1,
        }
      : { extra_balls: 1, super_scope: 1, remote_green: 1 },
    dustBuysUsed: savedState ? Math.max(0, Number(savedState.dustBuysUsed) || 0) : 0,
    buyingProp: false,
    hoveredPeg: null,
    lastHitArtifact: null,
  };

  /**
   * 序列化并保存物理弹珠台棋盘断点进度（切页/刷新无损恢复剩余球、分数与已清钉子）
   */
  const saveCp = () => {
    if (sim.finished || sim.settlingApi || sim.fever || loopToken === skipSaveLoopId) return;
    const orangeLeft = orangeTotal - sim.orangeCleared;
    if (sim.ballsLeft <= 0 || orangeLeft <= 0) return;
    // 尚未发射过任何一球且未用道具时不写入无意义空存档
    const totalInitBalls = stageDef.balls || 10;
    const usedAnyProp = sim.props.extra_balls !== 1 || sim.props.super_scope !== 1 || sim.props.remote_green !== 1 || sim.dustBuysUsed > 0;
    if (sim.score <= 0 && sim.ballsLeft >= totalInitBalls && !savedState && !usedAnyProp) return;
    saveArcadeCheckpoint(uid, "peggle", {
      stageDef,
      stageToken,
      powerId,
      artifacts,
      ballsLeft: sim.ballsLeft,
      score: sim.score,
      orangeCleared: sim.orangeCleared,
      pierceNextShots: sim.pierceNextShots,
      magnetTurns: sim.magnetTurns,
      superGuideActive: sim.superGuideActive,
      scopeHighlight: sim.scopeHighlight,
      props: { ...sim.props },
      dustBuysUsed: sim.dustBuysUsed,
      bucketX: Math.round(sim.bucketX),
      pegs: pegs.map((p) => ({
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
        baseX: Math.round(p.baseX * 10) / 10,
        baseY: Math.round(p.baseY * 10) / 10,
        r: p.r,
        moveAmp: p.moveAmp,
        moveSpeed: p.moveSpeed,
        movePhase: p.movePhase,
        idx: p.idx,
        kind: p.kind,
        cleared: Boolean(p.cleared || p.hit),
        iid: p.artifact?.iid || "",
      })),
    });
  };
  const onBeforeUnload = () => saveCp();
  window.addEventListener("beforeunload", onBeforeUnload);
  window.addEventListener("cc-arcade-flush", onBeforeUnload);

  const hudOrange = root.querySelector("#pgOrangeLeft");
  const hudBalls = root.querySelector("#pgBallsLeft");
  const hudScore = root.querySelector("#pgScore");
  const hudMult = root.querySelector("#pgMult");
  const hoverBar = root.querySelector("#pgHoverBar");

  const updateHud = () => {
    const leftOrange = Math.max(0, orangeTotal - sim.orangeCleared);
    if (hudOrange) hudOrange.textContent = String(leftOrange);
    if (hudBalls) hudBalls.textContent = String(sim.ballsLeft);
    if (hudScore) hudScore.textContent = sim.score.toLocaleString();
    if (hudMult) {
      const m = `×${getFeverMultiplier(sim.orangeCleared, orangeTotal)}`;
      if (sim.pierceActive || sim.pierceNextShots > 0) hudMult.textContent = `⚔️ 穿刺 · ${m}`;
      else if (sim.magnetTurns > 0) hudMult.textContent = `🧲 磁吸(${sim.magnetTurns}) · ${m}`;
      else hudMult.textContent = m;
    }
    window.dispatchEvent(new CustomEvent("cc-arcade-score", {
      detail: {
        game: "peggle",
        value: sim.score,
        subLine: zh ? `第 ${stageDef.stage} 关 · 清橙钉 ${sim.orangeCleared}/${orangeTotal}` : `Stage ${stageDef.stage} · ${sim.orangeCleared}/${orangeTotal} Orange`,
        highlightTag: sim.fever ? (zh ? "🌈 EXTREME FEVER 狂热通关！" : "🌈 EXTREME FEVER CLEAR!") : "",
        artifact: sim.lastHitArtifact || artifacts[0] || null,
      },
    }));
  };
  updateHud();

  const spawnParticles = (x, y, color, count = 14, speed = 4.2) => {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1 + Math.random() * speed;
      sim.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 1,
        life: 1,
        decay: 0.018 + Math.random() * 0.024,
        size: 2.5 + Math.random() * 3.8,
        color,
      });
    }
  };

  const addFloat = (x, y, text, color = "#fde047", size = 14) => {
    sim.floatTexts.push({ x, y, text, color, size, life: 1, vy: -1.15 });
  };

  const showBanner = (text) => {
    sim.bannerText = text;
    sim.bannerTimer = 115;
  };

  const getPointerPos = (ev) => {
    const rect = canvas.getBoundingClientRect();
    const clientX = ev.touches ? ev.touches[0].clientX : ev.clientX;
    const clientY = ev.touches ? ev.touches[0].clientY : ev.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * W,
      y: ((clientY - rect.top) / rect.height) * H,
    };
  };

  const updateAimFromPointer = (ev) => {
    const pt = getPointerPos(ev);
    let ang = Math.atan2(pt.y - CANNON_Y, pt.x - CANNON_X);
    if (ang < 0.14) ang = 0.14;
    if (ang > Math.PI - 0.14) ang = Math.PI - 0.14;
    sim.aimAngle = ang;

    let found = null;
    for (const p of pegs) {
      if (!p.cleared && Math.hypot(pt.x - p.x, pt.y - p.y) <= p.r + 5) {
        found = p;
        break;
      }
    }
    sim.hoveredPeg = found;
    if (hoverBar && found) {
      if (found.kind === "green") {
        const pwDef = pgMeta.powers.find((x) => x.id === powerId);
        hoverBar.innerHTML = `<span style="color:#4ade80;font-weight:900">🟢 ${zh ? "绿色技能钉！" : "GREEN POWER PEG!"}</span> ${powerIcon} ${esc(zh ? pwDef?.desc_zh : pwDef?.desc_en)}`;
      } else if (found.artifact) {
        const a = found.artifact;
        hoverBar.innerHTML = `${found.kind === "orange" ? "🟠" : found.kind === "purple" ? "🟣" : "🔵"} <strong>${esc(a.short_title)}</strong> · ${esc(yearLabel(a.year_display, ctx.lang))} · ${sizeBadge(a.max_dim_cm, ctx.lang)} · ${esc(deptLabel(a.department, ctx.lang))} <span class="badge tier-${a.tier}" style="margin-left:4px">${a.tier}</span>`;
      }
    }
  };

  const fireBall = () => {
    if (sim.finished || sim.fever || sim.balls.length > 0 || sim.ballsLeft <= 0) return;
    sim.ballsLeft -= 1;
    sim.turnScore = 0;
    sim.turnHits = 0;

    // 若上发撞中穿刺绿钉，本发整发继承赤红光剑无敌穿刺！
    if (sim.pierceNextShots > 0) {
      sim.pierceNextShots -= 1;
      sim.pierceActive = true;
      showBanner(zh ? "⚔️ 赤红光剑穿刺球已发射！沿途钉子直接粉碎！" : "⚔️ CRIMSON PIERCE BALL ACTIVE!");
    } else {
      sim.pierceActive = false;
    }

    const bx = CANNON_X + Math.cos(sim.aimAngle) * 26;
    const by = CANNON_Y + Math.sin(sim.aimAngle) * 26;
    sim.balls.push({
      x: bx,
      y: by,
      vx: Math.cos(sim.aimAngle) * LAUNCH_SPEED,
      vy: Math.sin(sim.aimAngle) * LAUNCH_SPEED,
      trail: [],
      stuckTicks: 0,
      portalCd: 0,
      isClone: false,
    });
    playPegLaunch();
    spawnParticles(bx, by, sim.pierceActive ? "#fb7185" : "#fde047", 12, 3.4);
    updateHud();
    saveCp();
  };

  let lastTouchAt = 0;
  canvas.onmousemove = updateAimFromPointer;
  canvas.addEventListener("touchstart", (e) => {
    if (e.cancelable) e.preventDefault();
    lastTouchAt = Date.now();
    if (e.touches[0]) updateAimFromPointer(e);
  }, { passive: false });
  canvas.addEventListener("touchmove", (e) => {
    if (e.cancelable) e.preventDefault();
    if (e.touches[0]) updateAimFromPointer(e);
  }, { passive: false });
  canvas.addEventListener("touchend", (e) => {
    if (e.cancelable) e.preventDefault();
    lastTouchAt = Date.now();
    fireBall();
  }, { passive: false });
  canvas.onclick = (e) => {
    if (Date.now() - lastTouchAt < 500) return;
    updateAimFromPointer(e);
    fireBall();
  };

  const hitPeg = (p, ball, instantClear = false) => {
    if (p.hit || p.cleared) return;
    p.hit = true;
    if (instantClear) p.cleared = true;
    p.hitAnim = 1;
    sim.turnHits += 1;

    const mult = getFeverMultiplier(sim.orangeCleared, orangeTotal);
    const basePts = p.kind === "purple" ? 500 : p.kind === "orange" ? 150 : p.kind === "green" ? 120 : 25;
    const gained = basePts * mult;
    sim.turnScore += gained;
    sim.score += gained;

    if (p.artifact) sim.lastHitArtifact = p.artifact;

    const colorMap = { orange: "#fb923c", purple: "#e879f9", green: "#4ade80", blue: "#60a5fa" };
    spawnParticles(p.x, p.y, colorMap[p.kind] || "#fde047", p.kind === "orange" || p.kind === "green" ? 18 : 10, 4.6);
    addFloat(p.x, p.y - 10, p.kind === "purple" ? `×3 CRIT +${gained}` : `+${gained}`, colorMap[p.kind], p.kind === "orange" ? 15 : 12);
    playPegBounce(sim.turnHits - 1, p.kind);

    if (p.kind === "orange") {
      sim.orangeCleared += 1;
      if (sim.orangeCleared >= orangeTotal && !sim.fever) {
        sim.fever = true;
        sim.shake = 14;
        playFeverFanfare();
        showBanner(zh ? "🌈 EXTREME FEVER!! 镇馆全清 · 冲向 100K 大奖槽！" : "🌈 EXTREME FEVER!! AIM FOR 100K!");
        for (let k = 0; k < 6; k++) {
          spawnParticles(100 + k * 115, 130 + (k % 2) * 90, ["#fde047", "#f43f5e", "#38bdf8", "#4ade80", "#c084fc", "#fb923c"][k], 26, 6.4);
        }
      }
    }

    if (p.kind === "green") {
      p.cleared = true; // 绿钉触发立即炸裂！
      playPegPowerup();
      sim.shake = 10;

      if (powerId === "multiball") {
        showBanner(zh ? "🫧 Oopbuy 气泡分裂！4 球同屏狂弹！" : "🫧 BUBBLE SPLIT! 4 BALLS ACTIVE!");
        addFloat(p.x, p.y - 24, zh ? "🫧 气泡分裂 ×4 球！" : "🫧 MULTIBALL ×4!", "#4ade80", 18);
        for (const spread of [-0.75, 0, 0.75]) {
          const sp = Math.max(8, Math.hypot(ball.vx, ball.vy));
          const a = Math.atan2(ball.vy, ball.vx) + spread;
          sim.balls.push({
            x: p.x,
            y: p.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - 2.2,
            trail: [],
            stuckTicks: 0,
            portalCd: 15,
            isClone: true,
          });
        }
      } else if (powerId === "shockwave") {
        sim.shake = 15;
        showBanner(zh ? "🎻 午夜交响震荡波！范围 145px 全部炸碎！" : "🎻 SYMPHONY SHOCKWAVE BLAST!");
        addFloat(p.x, p.y - 24, zh ? "🎻 震荡波清屏！" : "🎻 SHOCKWAVE!", "#4ade80", 19);
        sim.shockwaves.push(
          { x: p.x, y: p.y, r: 16, maxR: 150, life: 1, color: "#4ade80" },
          { x: p.x, y: p.y, r: 4, maxR: 120, life: 1, color: "#fde047" }
        );
        for (const other of pegs) {
          if (!other.hit && !other.cleared && Math.hypot(other.x - p.x, other.y - p.y) <= 148) {
            hitPeg(other, ball, true); // 震荡波范围内立即粉碎消失！
          }
        }
      } else if (powerId === "pierce_blade") {
        sim.pierceActive = true;
        sim.pierceNextShots += 1; // 不仅本发立刻无敌穿刺，下一发也整发继承！
        showBanner(zh ? "⚔️ 寒光利刃穿刺激活！本发 + 下发无敌碾碎一切！" : "⚔️ BLADE PIERCE ACTIVE (THIS + NEXT SHOT)!");
        addFloat(p.x, p.y - 24, zh ? "⚔️ 光剑穿刺激活！" : "⚔️ PIERCE ACTIVE!", "#fb7185", 19);
        sim.shockwaves.push({ x: p.x, y: p.y, r: 12, maxR: 85, life: 1, color: "#fb7185" });
      } else {
        sim.magnetTurns += 2;
        sim.score += 1000;
        showBanner(zh ? "🐈 埃及猫神磁吸激活（2 回合）！弹珠自动拐弯吸橙钉！" : "🐈 FELINE MAGNETISM ACTIVE (2 TURNS)!");
        addFloat(p.x, p.y - 24, zh ? "🧲 橙钉磁吸 +1000！" : "🧲 MAGNET +1000!", "#4ade80", 18);
      }
    }

    updateHud();
  };

  const pgPropStripEl = root.querySelector("#pgPropStrip");
  const pgPropGridEl = root.querySelector("#pgPropGrid");
  const pgPropMetaEl = root.querySelector("#pgPropMeta");

  const handlePgRefill = async (def) => {
    if (sim.finished || sim.buyingProp) return;
    if (sim.dustBuysUsed >= PG_MAX_DUST_BUYS) {
      return ctx.toast(zh ? `⚠️ 本关金粉补货已达上限 (${PG_MAX_DUST_BUYS} 次)` : `⚠️ Stage refill cap (${PG_MAX_DUST_BUYS}) reached!`);
    }
    const curDust = Number(ctx.profile?.dust) || 0;
    if (curDust < def.cost) {
      return ctx.toast(zh ? `✨ 金粉不足（需要 ${def.cost}，当前 ${curDust}）` : `✨ Need ${def.cost} Dust`);
    }
    sim.buyingProp = true;
    renderPgProps();
    const res = await apiPost("/api/v1/peggle", {
      action: "buy_prop",
      stage_token: stageToken,
      prop_id: def.id,
    });
    sim.buyingProp = false;
    if (!res.ok) {
      renderPgProps();
      return ctx.toast(res.data?.error || (zh ? "补货失败" : "Refill failed"));
    }
    if (res.data.profile) ctx.setProfile(res.data.profile);
    sim.dustBuysUsed = Number(res.data.buys_used) || (sim.dustBuysUsed + 1);
    sim.props[def.id] = (sim.props[def.id] || 0) + 1;
    playPegPowerup();
    ctx.toast(zh ? `✨ 消耗 ${def.cost} 金粉补货「${def.zh} +1」` : `✨ Refilled ${def.en} +1`);
    renderPgProps();
    saveCp();
  };

  const usePgProp = (propId) => {
    if (sim.finished || sim.fever) return;
    const def = PEGGLE_PROPS.find((p) => p.id === propId);
    if (!def) return;
    const cnt = sim.props[propId] || 0;
    if (cnt <= 0) {
      handlePgRefill(def);
      return;
    }

    if (propId === "extra_balls") {
      sim.props.extra_balls--;
      sim.ballsLeft += 2;
      playFreeBall();
      showBanner(zh ? "⚪ 备用金球空投！剩余弹珠 +2！" : "⚪ EXTRA BALLS +2!");
      addFloat(W / 2, 120, zh ? "⚪ +2 颗弹珠！" : "⚪ +2 BALLS!", "#93c5fd", 20);
      spawnParticles(CANNON_X, CANNON_Y + 20, "#93c5fd", 20, 4.8);
      updateHud();
      renderPgProps();
      saveCp();
      return;
    }

    if (propId === "super_scope") {
      sim.props.super_scope--;
      if (sim.superGuideActive && sim.scopeHighlight) {
        sim.magnetTurns += 2;
        showBanner(zh ? "🎯 瞄准镜超频！额外赠送 2 回合橙钉磁吸！" : "🎯 SCOPE OVERCLOCK! +2 MAGNET TURNS!");
      } else {
        sim.superGuideActive = true;
        sim.scopeHighlight = true;
        showBanner(zh ? "🎯 超级瞄准镜开启！超长二次反弹预测 + 橙钉高亮！" : "🎯 SUPER SCOPE ACTIVE! EXTENDED GUIDE + ORANGE LOCK!");
      }
      playPegPowerup();
      updateHud();
      renderPgProps();
      saveCp();
      return;
    }

    if (propId === "remote_green") {
      sim.props.remote_green--;
      const greenPeg = pegs.find((p) => !p.cleared && !p.hit && p.kind === "green");
      if (greenPeg) {
        // 构造虚拟参考弹珠以支持分裂/震荡/穿刺/磁吸全部 4 种特技！
        const virtualBall = sim.balls[0] || { vx: 0, vy: 8 };
        hitPeg(greenPeg, virtualBall, true);
      } else {
        // 若绿钉已全部清空，则在剩余橙钉最密集处释放震荡波清场！
        const remOranges = pegs.filter((p) => !p.cleared && !p.hit && p.kind === "orange");
        const center = remOranges[0] || pegs.find((p) => !p.cleared && !p.hit);
        if (center) {
          sim.shake = 14;
          playPegPowerup();
          showBanner(zh ? "🌈 远程翡翠天雷轰炸！135px 范围钉子全爆！" : "🌈 ORBITAL EMERALD BLAST!");
          sim.shockwaves.push(
            { x: center.x, y: center.y, r: 12, maxR: 140, life: 1, color: "#4ade80" },
            { x: center.x, y: center.y, r: 4, maxR: 110, life: 1, color: "#fde047" }
          );
          const vBall = sim.balls[0] || { vx: 0, vy: 8 };
          for (const other of pegs) {
            if (!other.cleared && !other.hit && Math.hypot(other.x - center.x, other.y - center.y) <= 135) {
              hitPeg(other, vBall, true);
            }
          }
        }
      }
      if (sim.orangeCleared >= orangeTotal && !sim.finished && sim.balls.length === 0) {
        endTurnCleanup();
      }
      renderPgProps();
      saveCp();
    }
  };

  const renderPgProps = () => {
    if (!pgPropGridEl || !pgPropStripEl) return;
    pgPropStripEl.style.display = "flex";
    const buysLeft = Math.max(0, PG_MAX_DUST_BUYS - sim.dustBuysUsed);
    pgPropGridEl.innerHTML = PEGGLE_PROPS.map((p) => {
      const cnt = sim.props[p.id] || 0;
      const armed = p.id === "super_scope" && sim.scopeHighlight;
      const canBuy = cnt === 0 && buysLeft > 0;
      const disabled = sim.finished || sim.fever || sim.buyingProp || (cnt === 0 && buysLeft <= 0);
      return `
        <button class="sk-prop-btn compact ${armed ? "armed" : ""} ${canBuy ? "refill" : ""}" data-pg-prop="${p.id}" title="${esc(zh ? p.tip_zh : p.tip_en)}" ${disabled ? "disabled" : ""}>
          <div class="sk-prop-top">
            <span class="sk-prop-ico">${p.icon}</span>
            <span class="sk-prop-cnt ${cnt > 0 ? "has" : ""}">${cnt > 0 ? `×${cnt}` : (canBuy ? `✨${p.cost}` : "0")}</span>
          </div>
          <div class="sk-prop-name">${esc(zh ? p.zh : p.en)}</div>
        </button>`;
    }).join("");
    pgPropGridEl.querySelectorAll("[data-pg-prop]").forEach((btn) => {
      btn.onclick = () => usePgProp(btn.dataset.pgProp);
    });
    if (pgPropMetaEl) {
      const curDust = Number(ctx.profile?.dust) || 0;
      pgPropMetaEl.innerHTML = zh
        ? `补货 <strong>${buysLeft}/${PG_MAX_DUST_BUYS}</strong> · ✨${curDust}`
        : `Refill <strong>${buysLeft}/${PG_MAX_DUST_BUYS}</strong> · ✨${curDust}`;
    }
  };
  renderPgProps();

  const showResultOverlay = async (won) => {
    if (sim.settlingApi) return;
    sim.settlingApi = true;
    skipSaveLoopId = loopToken;
    clearArcadeCheckpoint(uid, "peggle");
    window.removeEventListener("beforeunload", onBeforeUnload);
    window.removeEventListener("cc-arcade-flush", onBeforeUnload);

    if (won && sim.ballsLeft > 0) {
      sim.score += sim.ballsLeft * 10000;
      updateHud();
    }

    const res = await apiPost("/api/v1/peggle", {
      action: "complete_stage",
      stage_token: stageToken,
      won,
      score: sim.score,
      orange_cleared: sim.orangeCleared,
      telemetry: { elapsed_ms: Math.max(0, Date.now() - (sim.startedAt || Date.now())) },
    });
    if (res.ok) {
      pgMeta.stats = res.data.stats;
      if (res.data.profile) ctx.setProfile(res.data.profile);
      if (res.data.xp_award) window.dispatchEvent(new CustomEvent("cc-arcade-xp", { detail: res.data.xp_award }));
    }

    const rew = res.data?.rewards || {};
    const art = sim.lastHitArtifact || artifacts[0];
    const overlay = root.querySelector("#pgOverlay");
    if (!overlay) return;
    overlay.style.display = "flex";
    const nextStageNum = stageDef.stage + 1;
    overlay.innerHTML = `
      <div class="pg-overlay-card" style="max-width:440px">
        <div style="font-size:44px">${won ? "🏆" : "💥"}</div>
        <h3 style="margin:6px 0;color:${won ? "#fde047" : "#fca5a5"}">
          ${won
            ? (zh ? `🌈 狂热通关！${stageDef.name_zh}` : `🌈 STAGE CLEARED! ${stageDef.name_en}`)
            : (zh ? `挑战失败！还差 ${orangeTotal - sim.orangeCleared} 颗橙钉` : `Out of Balls! ${orangeTotal - sim.orangeCleared} Orange Pegs Left`)}
        </h3>
        <div style="font-size:28px;font-weight:950;color:#fff;margin:6px 0">${sim.score.toLocaleString()} <span style="font-size:13px;color:var(--gold)">PTS</span></div>

        ${(won || rew.xp) ? `
          <div style="display:flex;gap:6px;justify-content:center;flex-wrap:wrap;margin:10px 0">
            ${rew.xp ? `<span class="badge" style="background:rgba(56,189,248,.22);color:#7dd3fc;padding:5px 10px">⭐ +${rew.xp} XP</span>` : ""}
            ${rew.dust ? `<span class="badge" style="background:rgba(245,197,66,.22);color:#fde047;padding:5px 10px">✨ +${rew.dust} 修复金粉</span>` : ""}
            ${rew.free_crates ? `<span class="badge" style="background:rgba(34,197,94,.22);color:#86efac;padding:5px 10px">📦 +${rew.free_crates} 免费木箱！</span>` : ""}
            ${rew.mahogany_crates ? `<span class="badge" style="background:rgba(251,146,60,.28);color:#fed7aa;padding:5px 10px">🪵 +${rew.mahogany_crates} 高闪红木箱！</span>` : ""}
          </div>` : ""}

        ${art ? `
          <div style="display:flex;align-items:center;gap:10px;background:#0c1324;border:1px solid #263455;border-radius:10px;padding:8px 10px;margin:10px 0;text-align:left">
            <img src="${esc(art.img_url)}" style="width:52px;height:52px;object-fit:cover;border-radius:8px;flex-shrink:0" />
            <div style="min-width:0">
              <div style="font-size:10px;color:var(--gold)">${zh ? "本关压轴撞碎镇馆文物" : "Featured Relic"}</div>
              <div style="font-size:12px;font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(art.short_title)}</div>
              <div style="font-size:10.5px;color:var(--muted)">${esc(yearLabel(art.year_display, ctx.lang))} · ${sizeBadge(art.max_dim_cm, ctx.lang)}</div>
            </div>
          </div>` : ""}

        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:14px">
          ${won ? `<button class="btn" id="btnPgNextStage">🔥 ${nextStageNum <= 8 ? (zh ? `挑战第 ${nextStageNum} 关 ▶` : `Next: Stage ${nextStageNum} ▶`) : (zh ? `🌌 进军无尽第 ${nextStageNum} 关 ▶` : `🌌 Endless Stage ${nextStageNum} ▶`)}</button>` : ""}
          <button class="btn blue" id="btnPgPoster">📸 ${zh ? "晒战报 / 踢馆" : "Flex Poster"}</button>
          <button class="btn ${won ? "sec" : ""}" id="btnPgReplay">🔄 ${zh ? "再打一次" : "Replay"}</button>
        </div>
      </div>`;

    const postBtn = overlay.querySelector("#btnPgPoster");
    if (postBtn) {
      postBtn.onclick = () => openArcadePosterModal(ctx, {
        gameId: "peggle",
        primaryValue: sim.score,
        subLine: zh ? `${stageDef.name_zh} · 清橙钉 ${sim.orangeCleared}/${orangeTotal}` : `${stageDef.name_en} · ${sim.orangeCleared}/${orangeTotal}`,
        highlightTag: won ? (zh ? "🌈 EXTREME FEVER 彩虹狂热通关！" : "🌈 EXTREME FEVER CLEAR!") : "",
        artifact: art || null,
      });
    }

    const nextBtn = overlay.querySelector("#btnPgNextStage");
    if (nextBtn) {
      nextBtn.onclick = () => {
        pgMeta.selectedStage = nextStageNum;
        renderPeggleView(root, ctx);
      };
    }
    const repBtn = overlay.querySelector("#btnPgReplay");
    if (repBtn) repBtn.onclick = () => renderPeggleView(root, ctx);
  };

  const endTurnCleanup = () => {
    for (const p of pegs) {
      if (p.hit && !p.cleared) p.cleared = true;
    }
    if (sim.magnetTurns > 0) sim.magnetTurns -= 1;
    sim.pierceActive = false;

    // 紫色暴击钉每轮换位
    for (const p of pegs) {
      if (p.kind === "purple" && !p.cleared) p.kind = "blue";
    }
    const blues = pegs.filter((p) => !p.cleared && p.kind === "blue");
    if (blues.length) blues[Math.floor(Math.random() * blues.length)].kind = "purple";

    if (sim.turnHits >= 10) {
      sim.score += 2500;
      addFloat(W / 2, 240, zh ? "🔥 超级连击 10+ 钉！+2,500" : "🔥 10+ PEG COMBO! +2,500", "#fde047", 18);
    }
    updateHud();

    if (sim.fever || sim.orangeCleared >= orangeTotal) {
      sim.finished = true;
      // 预留 1.2 秒彩虹烟花狂欢 + 余球加分展示再弹结算卡！
      if (sim.ballsLeft > 0) {
        addFloat(W / 2, 230, zh ? `⚪ 剩余 ${sim.ballsLeft} 球奖励 +${(sim.ballsLeft * 10000).toLocaleString()}!` : `⚪ ${sim.ballsLeft} Balls Bonus +${(sim.ballsLeft * 10000).toLocaleString()}!`, "#86efac", 20);
      }
      sim.feverFireworkTicks = 75;
      setTimeout(() => {
        if (loopToken === activeLoopId) showResultOverlay(true);
      }, 1250);
    } else if (sim.ballsLeft <= 0) {
      sim.finished = true;
      showResultOverlay(false);
    } else {
      saveCp();
    }
  };

  const step = () => {
    if (loopToken !== activeLoopId || !document.body.contains(canvas)) {
      saveCp();
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("cc-arcade-flush", onBeforeUnload);
      return;
    }

    // 末钉极近慢镜头
    const orangeLeft = orangeTotal - sim.orangeCleared;
    let timeScale = 1;
    let slowTarget = null;
    if (orangeLeft === 1 && sim.balls.length > 0 && !sim.fever) {
      const lastOrange = pegs.find((p) => !p.cleared && !p.hit && p.kind === "orange");
      if (lastOrange) {
        for (const b of sim.balls) {
          if (Math.hypot(b.x - lastOrange.x, b.y - lastOrange.y) < 90) {
            timeScale = 0.28;
            slowTarget = lastOrange;
            break;
          }
        }
      }
    }

    sim.time += 0.016 * timeScale;
    if (sim.shake > 0) sim.shake = Math.max(0, sim.shake - 0.65);
    if (sim.bannerTimer > 0) sim.bannerTimer -= 1;

    // 狂热庆祝烟花连发
    if (sim.feverFireworkTicks > 0) {
      sim.feverFireworkTicks--;
      if (sim.feverFireworkTicks % 15 === 0) {
        spawnParticles(
          100 + Math.random() * (W - 200),
          90 + Math.random() * 240,
          ["#fde047", "#f43f5e", "#38bdf8", "#4ade80", "#c084fc"][Math.floor(Math.random() * 5)],
          22,
          5.8
        );
      }
    }

    for (const p of pegs) {
      if (p.moveAmp > 0 && !p.cleared) {
        p.x = p.baseX + Math.sin(sim.time * p.moveSpeed + p.movePhase) * p.moveAmp;
      }
      if (p.hitAnim > 0) p.hitAnim = Math.max(0, p.hitAnim - 0.04);
    }

    if (!sim.fever) {
      const bucketSpeed = stageDef.stage >= 6 ? 3.1 : 2.55;
      sim.bucketX += sim.bucketDir * bucketSpeed * timeScale;
      if (sim.bucketX < sim.bucketW / 2 + 16) { sim.bucketX = sim.bucketW / 2 + 16; sim.bucketDir = 1; }
      if (sim.bucketX > W - sim.bucketW / 2 - 16) { sim.bucketX = W - sim.bucketW / 2 - 16; sim.bucketDir = -1; }
    }

    // 子步物理积分
    const dt = timeScale / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) {
      for (let bi = sim.balls.length - 1; bi >= 0; bi--) {
        const b = sim.balls[bi];
        if (b.portalCd > 0 && s === 0) b.portalCd--;

        // 中央黑洞引力旋涡（第 7 关 / 无尽）
        if (vortex) {
          const vdx = vortex.x - b.x;
          const vdy = vortex.y - b.y;
          const vdist = Math.hypot(vdx, vdy);
          if (vdist > 14 && vdist < vortex.pullR) {
            const pull = (vortex.strength * (1 - vdist / vortex.pullR)) * dt;
            // 向心力 + 轻微切向旋涡力，打出华丽香蕉弧线！
            b.vx += (vdx / vdist) * pull - (vdy / vdist) * pull * 0.25;
            b.vy += (vdy / vdist) * pull + (vdx / vdist) * pull * 0.25;
          }
        }

        // 埃及猫神磁吸制导：靠近未撞橙钉 75px 自动拐弯吸过去！
        if (sim.magnetTurns > 0) {
          for (const p of pegs) {
            if (p.cleared || p.hit || p.kind !== "orange") continue;
            const mdx = p.x - b.x;
            const mdy = p.y - b.y;
            const md = Math.hypot(mdx, mdy);
            if (md > 6 && md < 78) {
              b.vx += (mdx / md) * 0.55 * dt;
              b.vy += (mdy / md) * 0.55 * dt;
              break;
            }
          }
        }

        b.vy += GRAVITY * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        // 限制最大速度防穿模
        const curSp = Math.hypot(b.vx, b.vy);
        if (curSp > 17) {
          b.vx = (b.vx / curSp) * 17;
          b.vy = (b.vy / curSp) * 17;
        }

        if (b.x < BALL_R + 10) { b.x = BALL_R + 10; b.vx = Math.abs(b.vx) * 0.88; }
        if (b.x > W - BALL_R - 10) { b.x = W - BALL_R - 10; b.vx = -Math.abs(b.vx) * 0.88; }
        if (b.y < BALL_R + 10) { b.y = BALL_R + 10; b.vy = Math.abs(b.vy) * 0.85; }

        // 🧱 铁壁挡板碰撞
        for (const bm of bumpers) {
          if (collideBumper(b, bm)) {
            spawnParticles(b.x, b.y, "#94a3b8", 5, 2.5);
          }
        }

        // 🌀 虫洞传送门
        if (portals.length >= 2 && b.portalCd <= 0) {
          for (let pi = 0; pi < portals.length; pi++) {
            const po = portals[pi];
            if (Math.hypot(b.x - po.x, b.y - po.y) < po.r + BALL_R - 4) {
              const exitPo = portals[po.pairIdx];
              spawnParticles(po.x, po.y, po.color, 16, 4.5);
              b.x = exitPo.x;
              b.y = exitPo.y;
              b.vx *= 1.1;
              b.vy = Math.min(-3, b.vy * 1.05);
              b.portalCd = 28;
              b.trail = [];
              spawnParticles(exitPo.x, exitPo.y, exitPo.color, 18, 5);
              playPegPowerup();
              addFloat(exitPo.x, exitPo.y - 24, zh ? "🌀 虫洞跃迁！" : "🌀 WARP!", exitPo.color, 15);
              break;
            }
          }
        }

        // 与文物钉碰撞
        for (const p of pegs) {
          if (p.cleared) continue;
          const dx = b.x - p.x;
          const dy = b.y - p.y;
          const dist = Math.hypot(dx, dy);
          const minDist = p.r + BALL_R;
          if (dist < minDist) {
            const wasPierce = sim.pierceActive;
            hitPeg(p, b, wasPierce);
            if (!wasPierce && !sim.pierceActive) {
              const nx = dx / (dist || 1);
              const ny = dy / (dist || 1);
              const overlap = minDist - dist;
              b.x += nx * overlap;
              b.y += ny * overlap;
              const dot = b.vx * nx + b.vy * ny;
              if (dot < 0) {
                b.vx = (b.vx - 2 * dot * nx) * RESTITUTION;
                b.vy = (b.vy - 2 * dot * ny) * RESTITUTION;
                if (Math.abs(b.vx) < 0.35) b.vx += (Math.random() - 0.5) * 0.8;
              }
            } else {
              // 赤红光剑穿刺态：直接粉碎钉子不反弹！
              p.cleared = true;
              spawnParticles(p.x, p.y, "#fb7185", 10, 5);
            }
          }
        }

        // 防卡球
        if (Math.hypot(b.vx, b.vy) < 0.45 && s === 0) {
          b.stuckTicks++;
          if (b.stuckTicks > 60) {
            for (const p of pegs) {
              if (p.hit && !p.cleared && Math.hypot(b.x - p.x, b.y - p.y) < p.r + BALL_R + 18) p.cleared = true;
            }
            b.vy = -3.4;
            b.vx += (Math.random() - 0.5) * 2.8;
            b.stuckTicks = 0;
          }
        } else if (s === 0) {
          b.stuckTicks = Math.max(0, b.stuckTicks - 2);
        }

        // 底部落底结算
        if (b.y > H - 22) {
          if (sim.fever) {
            const slotIdx = Math.min(4, Math.max(0, Math.floor((b.x / W) * 5)));
            const feverPts = [10000, 50000, 100000, 50000, 10000][slotIdx];
            sim.score += feverPts;
            addFloat(b.x, H - 55, `🌈 FEVER +${feverPts.toLocaleString()}!`, "#fde047", 21);
            spawnParticles(b.x, H - 26, "#fde047", 28, 6.2);
            updateHud();
          } else if (Math.abs(b.x - sim.bucketX) <= sim.bucketW / 2 + 4) {
            sim.ballsLeft += 1;
            sim.score += 1000;
            playFreeBall();
            addFloat(sim.bucketX, H - 55, zh ? "🧺 FREE BALL! 免费 +1 球！" : "🧺 FREE BALL! +1", "#4ade80", 17);
            spawnParticles(sim.bucketX, H - 26, "#4ade80", 22, 5.2);
            updateHud();
          }
          sim.balls.splice(bi, 1);
          if (sim.balls.length === 0) {
            endTurnCleanup();
          }
        }
      }
    }

    for (const b of sim.balls) {
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 16) b.trail.shift();
    }
    for (let i = sim.particles.length - 1; i >= 0; i--) {
      const pt = sim.particles[i];
      pt.x += pt.vx * timeScale;
      pt.y += pt.vy * timeScale;
      pt.vy += 0.08 * timeScale;
      pt.life -= pt.decay * timeScale;
      if (pt.life <= 0) sim.particles.splice(i, 1);
    }
    for (let i = sim.floatTexts.length - 1; i >= 0; i--) {
      const ft = sim.floatTexts[i];
      ft.y += ft.vy * timeScale;
      ft.life -= 0.016 * timeScale;
      if (ft.life <= 0) sim.floatTexts.splice(i, 1);
    }
    for (let i = sim.shockwaves.length - 1; i >= 0; i--) {
      const sw = sim.shockwaves[i];
      sw.r += 6.2;
      sw.life = Math.max(0, 1 - sw.r / sw.maxR);
      if (sw.life <= 0) sim.shockwaves.splice(i, 1);
    }

    // =========================================================================
    // 60fps 霓虹渲染 + 屏幕微震
    // =========================================================================
    c2d.save();
    if (sim.shake > 0.2) {
      c2d.translate((Math.random() - 0.5) * sim.shake, (Math.random() - 0.5) * sim.shake);
    }

    const bgGrad = c2d.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, sim.fever ? "#27103f" : "#0b1121");
    bgGrad.addColorStop(1, sim.fever ? "#111b3a" : "#070b15");
    c2d.fillStyle = bgGrad;
    c2d.fillRect(0, 0, W, H);

    c2d.strokeStyle = "rgba(245, 197, 66, 0.08)";
    c2d.lineWidth = 2;
    c2d.beginPath();
    c2d.arc(W / 2, H + 40, 390, Math.PI, Math.PI * 2);
    c2d.stroke();

    c2d.fillStyle = "#1c2742";
    c2d.fillRect(0, 0, 10, H);
    c2d.fillRect(W - 10, 0, 10, H);

    // 🕳️ 引力黑洞旋涡渲染
    if (vortex) {
      c2d.save();
      const vg = c2d.createRadialGradient(vortex.x, vortex.y, 6, vortex.x, vortex.y, vortex.pullR);
      vg.addColorStop(0, "rgba(168, 85, 247, 0.45)");
      vg.addColorStop(0.5, "rgba(139, 92, 246, 0.12)");
      vg.addColorStop(1, "rgba(0,0,0,0)");
      c2d.fillStyle = vg;
      c2d.beginPath();
      c2d.arc(vortex.x, vortex.y, vortex.pullR, 0, Math.PI * 2);
      c2d.fill();

      c2d.translate(vortex.x, vortex.y);
      c2d.rotate(sim.time * 2.6);
      c2d.strokeStyle = "#c084fc";
      c2d.lineWidth = 2.5;
      for (let arm = 0; arm < 3; arm++) {
        c2d.rotate((Math.PI * 2) / 3);
        c2d.beginPath();
        c2d.arc(0, 0, vortex.r + 6, 0, Math.PI * 0.75);
        c2d.stroke();
      }
      c2d.fillStyle = "#05070e";
      c2d.beginPath();
      c2d.arc(0, 0, vortex.r - 8, 0, Math.PI * 2);
      c2d.fill();
      c2d.restore();
    }

    // 🌀 时空传送门渲染
    for (const po of portals) {
      c2d.save();
      c2d.translate(po.x, po.y);
      c2d.rotate(sim.time * (po.label === "A" ? 3 : -3));
      c2d.shadowColor = po.color;
      c2d.shadowBlur = 18;
      c2d.strokeStyle = po.color;
      c2d.lineWidth = 4;
      c2d.beginPath();
      c2d.arc(0, 0, po.r, 0, Math.PI * 1.65);
      c2d.stroke();
      c2d.fillStyle = "rgba(8, 12, 24, 0.85)";
      c2d.beginPath();
      c2d.arc(0, 0, po.r - 4, 0, Math.PI * 2);
      c2d.fill();
      c2d.restore();

      c2d.fillStyle = po.color;
      c2d.font = "900 11px system-ui, sans-serif";
      c2d.textAlign = "center";
      c2d.fillText("🌀", po.x, po.y + 4);
    }

    // 🧱 铁壁不可摧毁挡板渲染
    for (const bm of bumpers) {
      c2d.save();
      c2d.translate(bm.x, bm.y);
      c2d.rotate(bm.angle);
      const bmg = c2d.createLinearGradient(0, -bm.h / 2, 0, bm.h / 2);
      bmg.addColorStop(0, "#94a3b8");
      bmg.addColorStop(0.5, "#475569");
      bmg.addColorStop(1, "#1e293b");
      c2d.fillStyle = bmg;
      c2d.strokeStyle = "#e2e8f0";
      c2d.lineWidth = 2;
      c2d.beginPath();
      c2d.roundRect(-bm.w / 2, -bm.h / 2, bm.w, bm.h, 6);
      c2d.fill();
      c2d.stroke();
      c2d.restore();
    }

    if (slowTarget) {
      c2d.save();
      c2d.strokeStyle = "rgba(253, 224, 71, 0.8)";
      c2d.lineWidth = 3;
      c2d.beginPath();
      c2d.arc(slowTarget.x, slowTarget.y, 28 + Math.sin(sim.time * 16) * 6, 0, Math.PI * 2);
      c2d.stroke();
      c2d.restore();
    }

    // 瞄准抛物线
    if (sim.balls.length === 0 && !sim.finished && !sim.fever) {
      const aimPts = computeAimPoints(sim.aimAngle, pegs, sim.superGuideActive);
      for (let i = 0; i < aimPts.length; i++) {
        const pt = aimPts[i];
        c2d.fillStyle = sim.pierceNextShots > 0
          ? `rgba(251, 113, 133, ${Math.max(0.18, 0.92 - i / aimPts.length)})`
          : pt.afterBounce
            ? `rgba(74, 222, 128, ${Math.max(0.15, 0.88 - i / aimPts.length)})`
            : `rgba(253, 224, 71, ${Math.max(0.12, 0.92 - i / aimPts.length)})`;
        c2d.beginPath();
        c2d.arc(pt.x, pt.y, pt.afterBounce ? 2.8 : 3.3, 0, Math.PI * 2);
        c2d.fill();
      }
    }

    // 绘制所有大都会文物钉（🟢 绿钉使用高辨识度霓虹翡翠 + 特技大图标，一眼锁定！）
    for (const p of pegs) {
      if (p.cleared) continue;
      const scale = 1 + p.hitAnim * 0.26;
      const r = p.r * scale;

      c2d.save();
      const palette = {
        orange: { fill: "#f97316", glow: "#fb923c", ring: "#fde047" },
        blue: { fill: "#2563eb", glow: "#60a5fa", ring: "#93c5fd" },
        green: { fill: "#16a34a", glow: "#4ade80", ring: "#86efac" },
        purple: { fill: "#a855f7", glow: "#e879f9", ring: "#f5d0fe" },
      }[p.kind] || { fill: "#2563eb", glow: "#60a5fa", ring: "#93c5fd" };

      if (p.kind === "green") {
        // 脉动翡翠外光环，让玩家一眼盯上绿钉！
        const pulseR = r + 4 + Math.sin(sim.time * 6 + p.idx) * 2.5;
        c2d.strokeStyle = "rgba(74, 222, 128, 0.55)";
        c2d.lineWidth = 2;
        c2d.beginPath();
        c2d.arc(p.x, p.y, pulseR, 0, Math.PI * 2);
        c2d.stroke();

        c2d.shadowColor = "#4ade80";
        c2d.shadowBlur = 16;
        const gg = c2d.createRadialGradient(p.x - 3, p.y - 3, 2, p.x, p.y, r);
        gg.addColorStop(0, "#bbf7d0");
        gg.addColorStop(0.55, "#22c55e");
        gg.addColorStop(1, "#14532d");
        c2d.fillStyle = gg;
        c2d.beginPath();
        c2d.arc(p.x, p.y, r, 0, Math.PI * 2);
        c2d.fill();
        c2d.lineWidth = 2.5;
        c2d.strokeStyle = "#ffffff";
        c2d.stroke();

        c2d.shadowBlur = 0;
        c2d.font = "14px system-ui, sans-serif";
        c2d.textAlign = "center";
        c2d.textBaseline = "middle";
        c2d.fillText(powerIcon, p.x, p.y + 1);
      } else {
        if (p.hit || p.kind === "orange" || p.kind === "purple") {
          c2d.shadowColor = palette.glow;
          c2d.shadowBlur = p.hit ? 18 : 11;
        }
        c2d.beginPath();
        c2d.arc(p.x, p.y, r, 0, Math.PI * 2);
        c2d.fillStyle = p.hit ? palette.ring : palette.fill;
        c2d.fill();

        const img = p.artifact ? imgMap.get(p.artifact.iid) : null;
        if (img && img.complete && img.naturalWidth > 0) {
          c2d.save();
          c2d.beginPath();
          c2d.arc(p.x, p.y, r - 2.8, 0, Math.PI * 2);
          c2d.clip();
          c2d.globalAlpha = p.hit ? 0.96 : 0.88;
          c2d.drawImage(img, p.x - r + 2, p.y - r + 2, (r - 2) * 2, (r - 2) * 2);
          c2d.restore();
        }
        c2d.lineWidth = p.kind === "orange" || p.kind === "purple" ? 3 : 2;
        c2d.strokeStyle = p.hit ? "#ffffff" : palette.ring;
        c2d.beginPath();
        c2d.arc(p.x, p.y, r - 0.5, 0, Math.PI * 2);
        c2d.stroke();
      }

      if (sim.scopeHighlight && p.kind === "orange" && !p.hit) {
        c2d.strokeStyle = "rgba(253, 224, 71, 0.55)";
        c2d.lineWidth = 1.6;
        c2d.beginPath();
        c2d.arc(p.x, p.y, r + 4.5 + Math.sin(sim.time * 7 + p.idx) * 2, 0, Math.PI * 2);
        c2d.stroke();
      }
      if (sim.hoveredPeg === p) {
        c2d.lineWidth = 2;
        c2d.strokeStyle = "#fde047";
        c2d.beginPath();
        c2d.arc(p.x, p.y, r + 6, 0, Math.PI * 2);
        c2d.stroke();
      }
      c2d.restore();
    }

    // 震荡波特效
    for (const sw of sim.shockwaves) {
      c2d.save();
      c2d.strokeStyle = sw.color || "#4ade80";
      c2d.globalAlpha = sw.life;
      c2d.lineWidth = 5;
      c2d.beginPath();
      c2d.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      c2d.stroke();
      c2d.restore();
    }

    // 底部接球桶 / 狂热 5 格大奖槽
    if (sim.fever) {
      const slotW = W / 5;
      const labels = ["10K", "50K", "100K!", "50K", "10K"];
      const cols = ["#2563eb", "#9333ea", "#f59e0b", "#9333ea", "#2563eb"];
      for (let i = 0; i < 5; i++) {
        c2d.fillStyle = cols[i];
        c2d.globalAlpha = 0.38;
        c2d.fillRect(i * slotW + 2, H - 34, slotW - 4, 34);
        c2d.globalAlpha = 1;
        c2d.strokeStyle = "#fde047";
        c2d.lineWidth = 2;
        c2d.strokeRect(i * slotW + 2, H - 34, slotW - 4, 34);
        c2d.fillStyle = "#fff";
        c2d.font = "900 14px system-ui, sans-serif";
        c2d.textAlign = "center";
        c2d.fillText(labels[i], i * slotW + slotW / 2, H - 12);
      }
    } else {
      const bx = sim.bucketX - sim.bucketW / 2;
      const bGrad = c2d.createLinearGradient(bx, H - 24, bx, H);
      bGrad.addColorStop(0, "#22c55e");
      bGrad.addColorStop(1, "#15803d");
      c2d.fillStyle = bGrad;
      c2d.beginPath();
      c2d.roundRect(bx, H - 24, sim.bucketW, 20, 8);
      c2d.fill();
      c2d.strokeStyle = "#bbf7d0";
      c2d.lineWidth = 2;
      c2d.stroke();
      c2d.fillStyle = "#042f14";
      c2d.font = "900 11px system-ui, sans-serif";
      c2d.textAlign = "center";
      c2d.fillText(zh ? "FREE BALL +1" : "FREE BALL", sim.bucketX, H - 10);
    }

    // 顶部炮台（穿刺就绪时发赤红光！）
    c2d.save();
    c2d.translate(CANNON_X, CANNON_Y);
    c2d.rotate(sim.aimAngle);
    c2d.fillStyle = sim.pierceNextShots > 0 || sim.pierceActive ? "#fb7185" : "#f5c542";
    c2d.strokeStyle = sim.pierceNextShots > 0 || sim.pierceActive ? "#ffe4e6" : "#fef08a";
    c2d.lineWidth = 2;
    c2d.beginPath();
    c2d.roundRect(0, -8, 30, 16, 6);
    c2d.fill();
    c2d.stroke();
    c2d.restore();

    c2d.beginPath();
    c2d.arc(CANNON_X, CANNON_Y, 18, 0, Math.PI * 2);
    c2d.fillStyle = "#1e293b";
    c2d.fill();
    c2d.lineWidth = 3;
    c2d.strokeStyle = sim.pierceNextShots > 0 || sim.pierceActive ? "#fb7185" : "#f5c542";
    c2d.stroke();

    // 弹珠与拖尾
    for (const b of sim.balls) {
      for (let i = 0; i < b.trail.length; i++) {
        const t = b.trail[i];
        const ratio = (i + 1) / b.trail.length;
        c2d.fillStyle = sim.pierceActive
          ? `rgba(251, 113, 133, ${ratio * 0.72})`
          : sim.magnetTurns > 0
            ? `rgba(74, 222, 128, ${ratio * 0.55})`
            : `rgba(253, 224, 71, ${ratio * 0.5})`;
        c2d.beginPath();
        c2d.arc(t.x, t.y, BALL_R * ratio * (sim.pierceActive ? 1.05 : 0.85), 0, Math.PI * 2);
        c2d.fill();
      }
      c2d.save();
      c2d.shadowColor = sim.pierceActive ? "#fb7185" : "#fde047";
      c2d.shadowBlur = sim.pierceActive ? 20 : 14;
      const g = c2d.createRadialGradient(b.x - 2, b.y - 2, 1, b.x, b.y, BALL_R);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.55, sim.pierceActive ? "#fb7185" : "#fde047");
      g.addColorStop(1, sim.pierceActive ? "#be123c" : "#d97706");
      c2d.fillStyle = g;
      c2d.beginPath();
      c2d.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
      c2d.fill();
      c2d.restore();
    }

    // 粒子与飘字
    for (const pt of sim.particles) {
      c2d.globalAlpha = Math.max(0, pt.life);
      c2d.fillStyle = pt.color;
      c2d.beginPath();
      c2d.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      c2d.fill();
    }
    c2d.globalAlpha = 1;

    for (const ft of sim.floatTexts) {
      c2d.save();
      c2d.globalAlpha = Math.max(0, ft.life);
      c2d.font = `900 ${ft.size}px system-ui, sans-serif`;
      c2d.textAlign = "center";
      c2d.strokeStyle = "rgba(0,0,0,0.85)";
      c2d.lineWidth = 3;
      c2d.strokeText(ft.text, ft.x, ft.y);
      c2d.fillStyle = ft.color;
      c2d.fillText(ft.text, ft.x, ft.y);
      c2d.restore();
    }

    // 顶部炫彩特技激活大横幅
    if (sim.bannerTimer > 0 && sim.bannerText) {
      const alpha = Math.min(1, sim.bannerTimer / 25);
      c2d.save();
      c2d.globalAlpha = alpha;
      c2d.fillStyle = "rgba(10, 15, 28, 0.86)";
      c2d.strokeStyle = "#4ade80";
      c2d.lineWidth = 2;
      c2d.beginPath();
      c2d.roundRect(W / 2 - 220, 62, 440, 34, 17);
      c2d.fill();
      c2d.stroke();
      c2d.fillStyle = "#fde047";
      c2d.font = "900 13.5px system-ui, sans-serif";
      c2d.textAlign = "center";
      c2d.fillText(sim.bannerText, W / 2, 84);
      c2d.restore();
    }

    c2d.restore();
    requestAnimationFrame(step);
  };

  requestAnimationFrame(step);
}
