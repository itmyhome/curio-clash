// V2.9 📦 《古董叠叠高（Curio Tower · 极限物理盖楼）》60fps 摆锤吊钩 + 3 大冲顶道具 + 断点续玩 + 重心摇摆 + 午夜侧风！
// 道具：⏱️子弹时间（慢放 6s + 清零侧风）/ 🧲磁吸对齐（下 1 箱必 PERFECT）/ 🏗️塔基加固（满宽 + 止晃 + 回血）
import { apiPost } from "./api.js";
import { clearArcadeCheckpoint, loadArcadeCheckpoint, saveArcadeCheckpoint } from "./arcade_save.js";
import { openArcadePosterModal } from "./arcade_share.js";
import { playFeverFanfare, playHit, playPegBounce, playPegLaunch, playPegPowerup } from "./duel_sfx.js";
import { esc } from "./i18n.js";

const W = 500;
const H = 580;
const BLOCK_H = 44;
const BASE_W = 148;
const GROUND_Y = H - 36;
const MAX_DUST_BUYS = 3;

const TOWER_PROPS = [
  { id: "slowmo", icon: "⏱️", key: "1", cost: 20, zh: "子弹时间", en: "Slow-Mo", tip_zh: "6 秒吊钩 42% 慢放 + 临时清零侧风", tip_en: "6s 42% crane slow-mo + zero wind" },
  { id: "auto_perfect", icon: "🧲", key: "2", cost: 25, zh: "磁吸对齐", en: "Auto-Perfect", tip_zh: "下 1 箱落地自动贴合中心，必出 PERFECT 连击！", tip_en: "Next crate auto-snaps for guaranteed PERFECT!" },
  { id: "stabilize", icon: "🏗️", key: "3", cost: 30, zh: "塔基加固", en: "Stabilize", tip_zh: "拉回满宽 + 清零高空晃动 + 回复 1 ❤️（满血+300分）", tip_en: "Full width + zero sway + heal 1 HP" },
];

let loopSeq = 0;

export async function mountTowerGame(root, ctx, arcadeState, forceNew = false) {
  const zh = ctx.lang === "zh";
  const mySeq = ++loopSeq;
  const uid = ctx.profile?.id || "";

  if (forceNew) clearArcadeCheckpoint(uid, "tower");
  const saved = !forceNew ? loadArcadeCheckpoint(uid, "tower") : null;
  const resumed = Boolean(
    saved &&
    saved.runToken &&
    Array.isArray(saved.stack) &&
    saved.stack.length > 0 &&
    (Number(saved.floor) > 0 || Number(saved.lives) < 3)
  );

  let runToken = saved?.runToken || "";
  let artifacts = saved?.artifacts || [];
  let stats = saved?.stats || arcadeState.stats || ctx.profile?.entitlements?.arcade || {};

  if (!resumed) {
    root.innerHTML = `<div class="panel" style="text-align:center;padding:28px;color:var(--muted)">📦 ${zh ? "正在启动午夜吊车与古董高塔…" : "Starting Midnight Museum Crane…"}</div>`;
    const useTrial = Boolean(arcadeState?.consumeChallengeTrial);
    if (arcadeState) arcadeState.consumeChallengeTrial = false;
    const startRes = await apiPost("/api/v1/arcade", { action: "start", game: "tower", challenge_trial: useTrial });
    if (mySeq !== loopSeq || !document.body.contains(root)) return;
    if (!startRes.ok) {
      root.innerHTML = `<div class="panel" style="color:#fca5a5">${esc(startRes.data.error || "Start failed")}</div>`;
      return;
    }
    runToken = startRes.data.run_token;
    artifacts = startRes.data.artifacts || [];
    stats = startRes.data.stats || arcadeState.stats || {};
  }

  const imgList = artifacts.map((a) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = a.img_url || `/api/img/${a.iid}`;
    return { img, art: a };
  });

  root.innerHTML = `
    <div class="arc-game-layout tower-layout">
      <div class="arc-canvas-col">
        <div class="arc-hud-row">
          <div class="pg-hud-pill gold"><span>🏢 ${zh ? "层数" : "Floor"}</span><strong id="twFloor">0</strong></div>
          <div class="pg-hud-pill blue"><span>⭐ ${zh ? "得分" : "Score"}</span><strong id="twScore">0</strong></div>
          <div class="pg-hud-pill orange"><span>${zh ? "生命" : "HP"}</span><strong id="twLives" style="letter-spacing:1px;font-size:13px">❤️❤️❤️</strong></div>
          <div class="pg-hud-pill purple"><span>🔥 ${zh ? "连击" : "Combo"}</span><strong id="twCombo">×0</strong></div>
        </div>
        <div class="tower-canvas-wrap">
          <canvas id="twCanvas" width="${W}" height="${H}"></canvas>
          <div class="pg-overlay" id="twOverlay" style="display:none"></div>
        </div>
      </div>

      <div class="arc-side-col">
        <div class="panel" style="padding:13px;margin-bottom:10px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px">
            <span style="font-size:12.5px;font-weight:900;color:var(--gold)">🧰 ${zh ? "冲顶战术道具（快捷键 1/2/3）" : "Tower Props (Keys 1/2/3)"}</span>
            <span style="font-size:10.5px;color:var(--muted)">${zh ? "10/15/20层免费充能" : "10/15/20F free charge"}</span>
          </div>
          <div class="arc-prop-grid3" id="twPropGrid"></div>
          <div class="sk-prop-meta" id="twPropMeta"></div>
          <button class="btn" id="btnTwDrop" style="width:100%;margin-top:10px;padding:11px;font-size:14.5px">⬇️ ${zh ? "立即放箱！（点击画面或按空格）" : "DROP CRATE! (Tap / Space)"}</button>
          <button class="btn sec sm" id="btnTwRestart" style="width:100%;margin-top:7px">🔄 ${zh ? "重新盖塔" : "Restart"}</button>
        </div>

        <div class="panel" style="padding:14px;margin-bottom:10px">
          <div style="font-size:12px;font-weight:900;color:var(--gold);margin-bottom:8px">🎯 ${zh ? "本局冲顶宝箱进度" : "Live Milestone Progress"}</div>
          <div style="margin-bottom:10px">
            <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:4px">
              <span>📦 ${zh ? "12 层 · 每日免费木箱" : "12F · Daily Free Crate"}</span>
              <strong id="twProg12" style="color:${stats.daily_crate_claimed ? "var(--green)" : "var(--gold)"}">${stats.daily_crate_claimed ? "✅" : "0 / 12"}</strong>
            </div>
            <div class="progress-bar" style="height:7px"><div class="progress-fill" id="twBar12" style="width:${stats.daily_crate_claimed ? 100 : 0}%"></div></div>
          </div>
          <div>
            <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:4px">
              <span>🪵 ${zh ? "22 层 · 每周高闪红木箱" : "22F · Weekly Mahogany Crate"}</span>
              <strong id="twProg22" style="color:${stats.weekly_mah_claimed ? "var(--green)" : "#fb923c"}">${stats.weekly_mah_claimed ? "✅" : "0 / 22"}</strong>
            </div>
            <div class="progress-bar" style="height:7px"><div class="progress-fill" id="twBar22" style="width:${stats.weekly_mah_claimed ? 100 : 0}%;background:linear-gradient(90deg,#f97316,#fde047)"></div></div>
          </div>
        </div>

        <div class="panel" style="padding:14px">
          <div style="font-size:12px;font-weight:900;color:var(--gold);margin-bottom:6px">🏆 ${zh ? "历史纪录与收益说明" : "Records & Dust"}</div>
          <div style="font-size:12px;color:#cbd5e1;line-height:1.65">
            • ${zh ? `历史最高塔：<strong>${stats.best_tower || 0} 层</strong>（最高 ${(stats.best_tower_score || 0).toLocaleString()} 分）` : `Best Tower: <strong>${stats.best_tower || 0} floors</strong>`}<br>
            • ${zh ? "每成功叠加 1 层 = 结算 +2 修复金粉（单局最高 +45）" : "+2 Curator Dust per floor (up to +45/run)"}
          </div>
        </div>
      </div>
    </div>
  `;

  const canvas = root.querySelector("#twCanvas");
  const c2d = canvas.getContext("2d");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  c2d.setTransform(dpr, 0, 0, dpr, 0, 0);

  const floorEl = root.querySelector("#twFloor");
  const scoreEl = root.querySelector("#twScore");
  const livesEl = root.querySelector("#twLives");
  const comboEl = root.querySelector("#twCombo");

  const defaultBase = { x: W / 2, y: GROUND_Y - BLOCK_H / 2, w: BASE_W + 24, h: BLOCK_H, floor: 0, artIdx: 0, gold: false, isBase: true };
  const savedProps = saved?.props || {};

  const sim = {
    startedAt: Date.now(),
    stack: resumed
      ? saved.stack.map((b) => ({
          x: Number(b.x) || W / 2,
          y: Number(b.y) || (GROUND_Y - BLOCK_H / 2),
          w: Math.max(40, Number(b.w) || BASE_W),
          h: Number(b.h) || BLOCK_H,
          floor: Number(b.floor) || 0,
          artIdx: Number(b.artIdx) || 0,
          gold: Boolean(b.gold),
          isBase: Boolean(b.isBase),
        }))
      : [defaultBase],
    falling: null,
    debris: [],
    particles: [],
    floats: [],
    time: 0,
    cranePhase: 0,
    cameraY: resumed ? (Number(saved.cameraY) || 0) : 0,
    targetCameraY: resumed ? (Number(saved.targetCameraY) || 0) : 0,
    craneAngle: 0,
    craneSpeed: 2.05,
    craneLen: 105,
    swayAmp: resumed ? Math.max(0, Number(saved.swayAmp) || 0) : 0,
    wind: resumed ? (Number(saved.wind) || 0) : 0,
    curW: resumed ? Math.max(44, Math.min(BASE_W, Number(saved.curW) || BASE_W)) : BASE_W,
    floor: resumed ? Math.max(0, Number(saved.floor) || 0) : 0,
    score: resumed ? Math.max(0, Number(saved.score) || 0) : 0,
    lives: resumed ? Math.max(1, Math.min(3, Number(saved.lives) || 3)) : 3,
    perfectStreak: resumed ? Math.max(0, Number(saved.perfectStreak) || 0) : 0,
    props: resumed
      ? {
          slowmo: Number.isFinite(Number(savedProps.slowmo)) ? Math.max(0, Number(savedProps.slowmo)) : 1,
          auto_perfect: Number.isFinite(Number(savedProps.auto_perfect)) ? Math.max(0, Number(savedProps.auto_perfect)) : 1,
          stabilize: Number.isFinite(Number(savedProps.stabilize)) ? Math.max(0, Number(savedProps.stabilize)) : 1,
        }
      : { slowmo: 1, auto_perfect: 1, stabilize: 1 },
    dustBuysUsed: resumed ? Math.max(0, Number(saved.dustBuysUsed) || 0) : 0,
    buyingProp: false,
    slowMoTicks: resumed ? Math.max(0, Number(saved.slowMoTicks) || 0) : 0,
    autoPerfectReady: resumed ? Boolean(saved.autoPerfectReady) : false,
    milestones: new Set(resumed && Array.isArray(saved.milestones) ? saved.milestones : []),
    shake: 0,
    gameOver: false,
    settled: false,
  };

  /**
   * 序列化并保存古董叠叠高断点进度
   */
  const saveCp = () => {
    if (sim.gameOver || sim.settled) return;
    if (sim.floor <= 0 && sim.lives >= 3 && !sim.autoPerfectReady && sim.slowMoTicks <= 0) return;
    saveArcadeCheckpoint(uid, "tower", {
      runToken,
      artifacts,
      stats,
      floor: sim.floor,
      score: sim.score,
      lives: sim.lives,
      perfectStreak: sim.perfectStreak,
      curW: Math.round(sim.curW * 10) / 10,
      swayAmp: Math.round(sim.swayAmp * 100) / 100,
      wind: Math.round(sim.wind * 100) / 100,
      cameraY: Math.round(sim.cameraY * 10) / 10,
      targetCameraY: Math.round(sim.targetCameraY * 10) / 10,
      props: { ...sim.props },
      dustBuysUsed: sim.dustBuysUsed,
      slowMoTicks: sim.slowMoTicks,
      autoPerfectReady: sim.autoPerfectReady,
      milestones: [...sim.milestones],
      stack: sim.stack.map((b) => ({
        x: Math.round(b.x * 10) / 10,
        y: Math.round(b.y * 10) / 10,
        w: Math.round(b.w * 10) / 10,
        h: b.h,
        floor: b.floor,
        artIdx: b.artIdx,
        gold: b.gold,
        isBase: b.isBase,
      })),
    });
  };
  const onBeforeUnload = () => saveCp();
  window.addEventListener("beforeunload", onBeforeUnload);
  window.addEventListener("cc-arcade-flush", onBeforeUnload);

  if (resumed) {
    ctx.toast(zh ? `📦 已续玩上次叠叠高进度（第 ${sim.floor} 层 · ${sim.score.toLocaleString()} 分）` : `📦 Resumed Tower (${sim.floor}F · ${sim.score.toLocaleString()} pts)`);
  }

  const prog12El = root.querySelector("#twProg12");
  const bar12El = root.querySelector("#twBar12");
  const prog22El = root.querySelector("#twProg22");
  const bar22El = root.querySelector("#twBar22");

  const syncHud = () => {
    if (floorEl) floorEl.textContent = String(sim.floor);
    if (scoreEl) scoreEl.textContent = sim.score.toLocaleString();
    if (livesEl) livesEl.textContent = sim.lives > 0 ? "❤️".repeat(sim.lives) : "💔";
    if (comboEl) comboEl.textContent = `×${sim.perfectStreak}`;
    if (!stats.daily_crate_claimed) {
      if (prog12El) prog12El.textContent = sim.floor >= 12 ? "✅ 达成！" : `${Math.min(12, sim.floor)} / 12`;
      if (bar12El) bar12El.style.width = `${Math.min(100, Math.round((sim.floor / 12) * 100))}%`;
    }
    if (!stats.weekly_mah_claimed) {
      if (prog22El) prog22El.textContent = sim.floor >= 22 ? "✅ 达成！" : `${Math.min(22, sim.floor)} / 22`;
      if (bar22El) bar22El.style.width = `${Math.min(100, Math.round((sim.floor / 22) * 100))}%`;
    }
    const topBlk = sim.stack[sim.stack.length - 1];
    window.dispatchEvent(new CustomEvent("cc-arcade-score", {
      detail: {
        game: "tower",
        value: sim.floor,
        subLine: zh ? `本局盖楼得分：${sim.score.toLocaleString()} 分 · 连击 ×${sim.perfectStreak}` : `Score: ${sim.score.toLocaleString()} pts`,
        highlightTag: sim.floor >= 22 ? (zh ? "👑 突破 22 层冲顶大师！" : "👑 22F SKYMASTER!") : (sim.floor >= 12 ? (zh ? "📦 突破 12 层解锁每日木箱！" : "📦 12F CRATE UNLOCKED!") : ""),
        artifact: imgList[topBlk?.artIdx || 0]?.art || artifacts[0] || null,
      },
    }));
  };
  const propGridEl = root.querySelector("#twPropGrid");
  const propMetaEl = root.querySelector("#twPropMeta");

  const handlePropRefill = async (def) => {
    if (sim.gameOver || sim.buyingProp) return;
    if (sim.dustBuysUsed >= MAX_DUST_BUYS) {
      return ctx.toast(zh ? `⚠️ 本局金粉补货已达上限 (${MAX_DUST_BUYS} 次)` : `⚠️ Refill cap (${MAX_DUST_BUYS}) reached!`);
    }
    const curDust = Number(ctx.profile?.dust) || 0;
    if (curDust < def.cost) {
      return ctx.toast(zh ? `✨ 金粉不足（需要 ${def.cost}，当前 ${curDust}）` : `✨ Need ${def.cost} Dust`);
    }
    sim.buyingProp = true;
    renderProps();
    const res = await apiPost("/api/v1/arcade", {
      action: "buy_prop",
      game: "tower",
      run_token: runToken,
      prop_id: def.id,
    });
    sim.buyingProp = false;
    if (!res.ok) {
      renderProps();
      return ctx.toast(res.data?.error || (zh ? "补货失败" : "Refill failed"));
    }
    if (res.data.profile) ctx.setProfile(res.data.profile);
    sim.dustBuysUsed = Number(res.data.buys_used) || (sim.dustBuysUsed + 1);
    sim.props[def.id] = (sim.props[def.id] || 0) + 1;
    playPegPowerup();
    ctx.toast(zh ? `✨ 消耗 ${def.cost} 金粉补货「${def.zh} +1」` : `✨ Refilled ${def.en} +1`);
    renderProps();
    saveCp();
  };

  const useTowerProp = (propId) => {
    if (sim.gameOver) return;
    const def = TOWER_PROPS.find((p) => p.id === propId);
    if (!def) return;
    const cnt = sim.props[propId] || 0;
    if (cnt <= 0) {
      handlePropRefill(def);
      return;
    }

    if (propId === "slowmo") {
      sim.props.slowmo--;
      sim.slowMoTicks = Math.max(sim.slowMoTicks, 360); // 6 秒 42% 慢放 + 停风
      playPegPowerup();
      addFloat(W / 2, sim.cameraY + 120, zh ? "⏱️ 子弹时间 6s！吊钩慢放 + 侧风暂停！" : "⏱️ SLOW-MO 6s! ZERO WIND!", "#38bdf8", 17);
      renderProps();
      saveCp();
      return;
    }

    if (propId === "auto_perfect") {
      if (sim.autoPerfectReady) {
        ctx.toast(zh ? "🧲 下一箱已开启黄金磁吸对齐啦，直接放箱吧！" : "🧲 Auto-Perfect already armed!");
        return;
      }
      sim.props.auto_perfect--;
      sim.autoPerfectReady = true;
      playPegPowerup();
      addFloat(W / 2, sim.cameraY + 120, zh ? "🧲 磁吸对齐已就绪！下 1 箱必出 PERFECT！" : "🧲 AUTO-PERFECT ARMED!", "#fde047", 17);
      renderProps();
      saveCp();
      return;
    }

    if (propId === "stabilize") {
      sim.props.stabilize--;
      sim.curW = BASE_W;
      sim.swayAmp = 0;
      sim.wind = 0;
      const healed = sim.lives < 3;
      if (healed) {
        sim.lives++;
      } else {
        sim.score += 300;
      }
      const top = sim.stack[sim.stack.length - 1];
      if (top && !top.isBase) top.w = Math.max(top.w, BASE_W);
      spawnParticles(W / 2, (top?.y || GROUND_Y) - 20, "#4ade80", 26);
      playFeverFanfare();
      addFloat(
        W / 2,
        (top?.y || GROUND_Y) - 45,
        healed ? (zh ? "🏗️ 塔基加固！满宽 + 止晃 + 1 ❤️" : "🏗️ STABILIZED! +1 HP") : (zh ? "🏗️ 塔基满宽止晃！满血奖励 +300 分" : "🏗️ STABILIZED! +300 PTS"),
        "#4ade80",
        17
      );
      syncHud();
      renderProps();
      saveCp();
    }
  };

  const renderProps = () => {
    if (!propGridEl) return;
    const buysLeft = Math.max(0, MAX_DUST_BUYS - sim.dustBuysUsed);
    propGridEl.innerHTML = TOWER_PROPS.map((p) => {
      const cnt = sim.props[p.id] || 0;
      const armed = (p.id === "auto_perfect" && sim.autoPerfectReady) || (p.id === "slowmo" && sim.slowMoTicks > 0);
      const canBuy = cnt === 0 && buysLeft > 0;
      const disabled = sim.gameOver || sim.buyingProp || (cnt === 0 && buysLeft <= 0);
      return `
        <button class="sk-prop-btn ${armed ? "armed" : ""} ${canBuy ? "refill" : ""}" data-tw-prop="${p.id}" title="${esc(zh ? p.tip_zh : p.tip_en)}" ${disabled ? "disabled" : ""}>
          <div class="sk-prop-top">
            <span class="sk-prop-ico">${p.icon}</span>
            <span class="sk-prop-cnt ${cnt > 0 ? "has" : ""}">${cnt > 0 ? `×${cnt}` : (canBuy ? `✨${p.cost}` : "0")}</span>
          </div>
          <div class="sk-prop-name">${esc(zh ? p.zh : p.en)}</div>
        </button>`;
    }).join("");
    propGridEl.querySelectorAll("[data-tw-prop]").forEach((btn) => {
      btn.onclick = () => useTowerProp(btn.dataset.twProp);
    });
    if (propMetaEl) {
      const curDust = Number(ctx.profile?.dust) || 0;
      propMetaEl.innerHTML = zh
        ? `💡 用完可花金粉补货（本局余 <strong>${buysLeft}/${MAX_DUST_BUYS}</strong> 次 · 金粉 <strong>${curDust}</strong>）`
        : `💡 Refill with Dust (<strong>${buysLeft}/${MAX_DUST_BUYS}</strong> left · Dust <strong>${curDust}</strong>)`;
    }
  };

  const grantTowerCharge = (key, labelZh, labelEn) => {
    if (sim.milestones.has(key)) return;
    sim.milestones.add(key);
    const sorted = [...TOWER_PROPS].sort((a, b) => (sim.props[a.id] || 0) - (sim.props[b.id] || 0));
    const pick = sorted[0];
    sim.props[pick.id] = (sim.props[pick.id] || 0) + 1;
    addFloat(W / 2, sim.cameraY + 148, `${pick.icon} ${zh ? `${labelZh} · ${pick.zh} +1` : `${labelEn} · ${pick.en} +1`}`, "#86efac", 15);
    renderProps();
  };

  syncHud();
  renderProps();

  const spawnParticles = (x, y, color, cnt = 16) => {
    for (let i = 0; i < cnt; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 4.5;
      sim.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1.5, life: 1, color, size: 2.5 + Math.random() * 3 });
    }
  };

  const addFloat = (x, y, txt, color = "#fde047", size = 18) => {
    sim.floats.push({ x, y, txt, color, size, life: 1 });
  };

  const getCraneTip = () => {
    const pivotY = sim.cameraY + 14;
    const x = W / 2 + Math.sin(sim.craneAngle) * (135 + Math.min(40, sim.floor * 1.5));
    const y = pivotY + 62 + Math.cos(sim.craneAngle) * 26;
    return { pivotX: W / 2, pivotY, x, y };
  };

  const dropCrate = () => {
    if (sim.gameOver || sim.falling) return;
    const tip = getCraneTip();
    const nextFloor = sim.floor + 1;
    const isAutoPerf = sim.autoPerfectReady;
    if (isAutoPerf) {
      sim.autoPerfectReady = false;
      renderProps();
    }
    sim.falling = {
      x: tip.x,
      y: tip.y + BLOCK_H / 2,
      vx: Math.cos(sim.craneAngle) * (sim.slowMoTicks > 0 ? 0.55 : 1.25),
      vy: 2.2,
      w: sim.curW,
      h: BLOCK_H,
      floor: nextFloor,
      artIdx: nextFloor % Math.max(1, imgList.length),
      gold: nextFloor % 5 === 0,
      autoPerfect: isAutoPerf,
    };
    playPegLaunch();
  };

  const onKeyDown = (e) => {
    if (!document.body.contains(canvas)) return;
    if (e.code === "Space") {
      e.preventDefault();
      dropCrate();
    } else if (e.key === "1") {
      useTowerProp("slowmo");
    } else if (e.key === "2") {
      useTowerProp("auto_perfect");
    } else if (e.key === "3") {
      useTowerProp("stabilize");
    }
  };
  window.addEventListener("keydown", onKeyDown);
  const cleanup = () => {
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("beforeunload", onBeforeUnload);
    window.removeEventListener("cc-arcade-flush", onBeforeUnload);
  };

  canvas.addEventListener("pointerdown", (e) => {
    if (e.cancelable) e.preventDefault();
    dropCrate();
  });
  root.querySelector("#btnTwDrop").addEventListener("pointerdown", (e) => {
    if (e.cancelable) e.preventDefault();
    dropCrate();
  });
  root.querySelector("#btnTwRestart").onclick = () => {
    sim.settled = true;
    clearArcadeCheckpoint(uid, "tower");
    cleanup();
    mountTowerGame(root, ctx, arcadeState, true);
  };

  const finishTower = async () => {
    if (sim.settled) return;
    sim.settled = true;
    sim.gameOver = true;
    clearArcadeCheckpoint(uid, "tower");
    cleanup();

    const res = await apiPost("/api/v1/arcade", {
      action: "finish",
      game: "tower",
      run_token: runToken,
      score: sim.score,
      metric: sim.floor,
      won: sim.floor >= 22,
      telemetry: { elapsed_ms: Math.max(0, Date.now() - (sim.startedAt || Date.now())) },
    });
    if (res.ok) {
      arcadeState.stats = res.data.stats;
      if (res.data.profile) ctx.setProfile(res.data.profile);
      if (res.data.xp_award) window.dispatchEvent(new CustomEvent("cc-arcade-xp", { detail: res.data.xp_award }));
    }
    const rew = res.data?.rewards || {};
    const ov = root.querySelector("#twOverlay");
    if (!ov) return;
    ov.style.display = "flex";
    ov.innerHTML = `
      <div class="pg-overlay-card" style="max-width:360px">
        <div style="font-size:44px">${sim.floor >= 22 ? "👑" : "🏛️"}</div>
        <h3 style="margin:6px 0;color:var(--gold)">${zh ? `博物馆高塔封顶：${sim.floor} 层！` : `Tower Complete: ${sim.floor} Floors!`}</h3>
        <div style="font-size:28px;font-weight:950;color:#fff">${sim.score.toLocaleString()} <span style="font-size:12px;color:var(--gold)">PTS</span></div>
        <div style="display:flex;gap:6px;justify-content:center;flex-wrap:wrap;margin:10px 0 14px">
          ${rew.xp ? `<span class="badge" style="background:rgba(56,189,248,.22);color:#7dd3fc;padding:5px 9px">⭐ +${rew.xp} XP</span>` : ""}
          ${rew.dust ? `<span class="badge" style="background:rgba(245,197,66,.22);color:#fde047;padding:5px 9px">✨ +${rew.dust} 金粉</span>` : ""}
          ${rew.free_crates ? `<span class="badge" style="background:rgba(34,197,94,.22);color:#86efac;padding:5px 9px">📦 +1 免费木箱！</span>` : ""}
          ${rew.mahogany_crates ? `<span class="badge" style="background:rgba(251,146,60,.28);color:#fed7aa;padding:5px 9px">🪵 +1 高闪红木箱！</span>` : ""}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn blue" id="btnTwPoster" style="flex:1">📸 ${zh ? "晒战报 / 踢馆" : "Flex Poster"}</button>
          <button class="btn" id="btnTwAgain" style="flex:1">📦 ${zh ? "再盖一座！" : "Build Again!"}</button>
        </div>
      </div>`;
    ov.querySelector("#btnTwPoster").onclick = () => {
      const topBlk = sim.stack[sim.stack.length - 1];
      openArcadePosterModal(ctx, {
        gameId: "tower",
        primaryValue: sim.floor,
        subLine: zh ? `高塔得分：${sim.score.toLocaleString()} 分` : `Tower Score: ${sim.score.toLocaleString()} pts`,
        highlightTag: sim.floor >= 22 ? (zh ? "👑 突破 22 层解锁高闪红木箱！" : "👑 22F MASTER!") : "",
        artifact: imgList[topBlk?.artIdx || 0]?.art || artifacts[0] || null,
      });
    };
    ov.querySelector("#btnTwAgain").onclick = () => mountTowerGame(root, ctx, arcadeState, true);
  };

  const step = () => {
    if (mySeq !== loopSeq || !document.body.contains(canvas)) {
      saveCp();
      cleanup();
      return;
    }

    sim.time += 0.016;
    if (sim.shake > 0) sim.shake = Math.max(0, sim.shake - 0.8);
    if (sim.slowMoTicks > 0) {
      sim.slowMoTicks--;
      if (sim.slowMoTicks === 0) renderProps();
    }

    // 吊钩摆动速度随楼层自然递增；子弹时间平滑减速至 42% 且暂停侧风！
    sim.craneSpeed = 2.0 + Math.min(2.2, sim.floor * 0.085);
    const speedMult = sim.slowMoTicks > 0 ? 0.42 : 1;
    sim.cranePhase += 0.016 * sim.craneSpeed * speedMult;
    sim.craneAngle = Math.sin(sim.cranePhase) * 0.92;

    // 塔身整体随高度摇摆
    const swayOffset = sim.swayAmp > 0 ? Math.sin(sim.time * 1.9) * sim.swayAmp : 0;

    // 平滑摄像机爬升
    sim.cameraY += (sim.targetCameraY - sim.cameraY) * 0.1;

    // 更新下落中的文物箱
    if (sim.falling && !sim.gameOver) {
      const f = sim.falling;
      const top = sim.stack[sim.stack.length - 1];
      const topX = top.x + (top.isBase ? 0 : swayOffset);
      const targetY = top.y - BLOCK_H;

      f.vy += 0.56;
      if (f.autoPerfect) {
        // 🧲 磁吸对齐：平滑拉向塔顶中心！
        f.x += (topX - f.x) * 0.24;
        f.vx *= 0.72;
      } else {
        const effWind = sim.slowMoTicks > 0 ? 0 : sim.wind;
        f.vx += effWind * 0.04;
        f.x += f.vx;
      }
      f.y += f.vy;

      if (f.y >= targetY) {
        const dx = f.autoPerfect ? 0 : (f.x - topX);
        const absDx = Math.abs(dx);
        const maxAllowed = (top.w + f.w) * 0.42;

        if (f.autoPerfect || absDx <= maxAllowed) {
          // 成功接住！判断是否 PERFECT
          const isPerfect = f.autoPerfect || absDx <= 9;
          let placedX = f.x - swayOffset;
          let placedW = f.w;

          if (isPerfect) {
            placedX = top.x;
            sim.perfectStreak++;
            // 连击 3 次 PERFECT 恢复塔身宽度 + 稳住晃动！
            if (sim.perfectStreak >= 3) {
              placedW = Math.min(BASE_W, placedW + 10);
              sim.swayAmp = Math.max(0, sim.swayAmp - 5);
            }
            const pts = (100 + sim.perfectStreak * 40) * (f.gold ? 2 : 1);
            sim.score += pts;
            playPegBounce(Math.min(16, 4 + sim.perfectStreak), "orange");
            spawnParticles(topX, targetY, "#fde047", 24);
            addFloat(topX, targetY - 24, `✨ PERFECT ×${sim.perfectStreak}! +${pts}`, "#fde047", 19);
            if (f.gold) {
              playPegPowerup();
              addFloat(topX, targetY - 48, zh ? "👑 黄金镇馆层 双倍分！" : "👑 GOLD FLOOR 2×!", "#fb923c", 16);
            }
          } else {
            sim.perfectStreak = 0;
            // 切掉悬空多出的一截，让它旋转坠落（超真实爽感！）
            const overlapW = Math.max(44, Math.min(top.w, f.w) - absDx * 0.55);
            const cutW = Math.max(12, f.w - overlapW);
            const cutSide = dx > 0 ? 1 : -1;
            sim.debris.push({
              x: f.x + cutSide * (overlapW / 2 + cutW / 2),
              y: targetY,
              w: cutW,
              h: BLOCK_H,
              vx: cutSide * (2.5 + Math.random() * 2),
              vy: -1.5,
              rot: 0,
              vrot: cutSide * 0.14,
              color: f.gold ? "#f59e0b" : "#3b82f6",
            });
            placedW = overlapW;
            placedX = top.x + dx * 0.45;
            sim.swayAmp = Math.min(28, sim.swayAmp + absDx * 0.12);
            const pts = Math.round(50 * (f.gold ? 2 : 1));
            sim.score += pts;
            playPegBounce(2, "blue");
            spawnParticles(f.x, targetY, "#93c5fd", 10);
            addFloat(f.x, targetY - 18, `+${pts}`, "#93c5fd", 15);
          }

          sim.floor = f.floor;
          sim.curW = placedW;
          sim.stack.push({
            x: placedX,
            y: targetY,
            w: placedW,
            h: BLOCK_H,
            floor: f.floor,
            artIdx: f.artIdx,
            gold: f.gold,
            isBase: false,
          });
          sim.falling = null;

          // 每过 4 层升高镜头
          if (sim.floor >= 4) {
            sim.targetCameraY = -(sim.floor - 3) * BLOCK_H;
          }
          // 第 8 层起随机吹起午夜侧风！
          if (sim.floor >= 7) {
            const dir = Math.random() < 0.5 ? -1 : 1;
            sim.wind = dir * (0.4 + Math.min(1.6, (sim.floor - 6) * 0.12));
          }
          if (sim.floor === 10) grantTowerCharge("f10", "突破10层奖励", "10F Bonus");
          if (sim.floor === 15) grantTowerCharge("f15", "突破15层奖励", "15F Bonus");
          if (sim.floor === 20) grantTowerCharge("f20", "突破20层奖励", "20F Bonus");
          if (sim.perfectStreak === 5) grantTowerCharge("p5", "5连PERFECT奖励", "5× Perfect");
          if (sim.floor === 12 || sim.floor === 22) {
            playFeverFanfare();
            addFloat(W / 2, targetY - 60, sim.floor === 12 ? (zh ? "🎉 突破 12 层！解锁每日木箱！" : "🎉 12 FLOORS! DAILY CRATE!") : (zh ? "👑 突破 22 层！解锁每周红木箱！" : "👑 22 FLOORS! MAHOGANY CRATE!"), "#4ade80", 17);
          }
          syncHud();
          saveCp();
        } else if (f.y > top.y + 40) {
          // 没接住，整箱坠毁！
          sim.debris.push({
            x: f.x, y: f.y, w: f.w, h: f.h,
            vx: f.vx * 1.3, vy: f.vy, rot: 0, vrot: (dx > 0 ? 1 : -1) * 0.16,
            color: "#ef4444",
          });
          sim.falling = null;
          sim.perfectStreak = 0;
          sim.lives--;
          sim.shake = 14;
          playHit(true);
          addFloat(W / 2, top.y - 40, zh ? "💥 摔碎一箱！-1 ❤️" : "💥 DROPPED! -1 ❤️", "#ef4444", 18);
          syncHud();
          if (sim.lives <= 0) {
            finishTower();
          } else {
            saveCp();
          }
        }
      }
    }

    // 碎片/粒子/飘字更新
    for (let i = sim.debris.length - 1; i >= 0; i--) {
      const d = sim.debris[i];
      d.vy += 0.45; d.x += d.vx; d.y += d.vy; d.rot += d.vrot;
      if (d.y > sim.cameraY + H + 120) sim.debris.splice(i, 1);
    }
    for (let i = sim.particles.length - 1; i >= 0; i--) {
      const p = sim.particles[i];
      p.x += p.vx; p.y += p.vy; p.vy += 0.1; p.life -= 0.03;
      if (p.life <= 0) sim.particles.splice(i, 1);
    }
    for (let i = sim.floats.length - 1; i >= 0; i--) {
      const f = sim.floats[i];
      f.y -= 1.2; f.life -= 0.022;
      if (f.life <= 0) sim.floats.splice(i, 1);
    }

    // ================= 绘制 60fps 星空古董高塔 =================
    c2d.save();
    if (sim.shake > 0.2) c2d.translate((Math.random() - 0.5) * sim.shake, (Math.random() - 0.5) * sim.shake);

    // 随楼层升高，天空从午夜都市渐变为深邃银河！
    const skyRatio = Math.min(1, sim.floor / 22);
    const sky = c2d.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, skyRatio > 0.5 ? "#060516" : "#0b132b");
    sky.addColorStop(1, skyRatio > 0.5 ? "#1b1440" : "#152342");
    c2d.fillStyle = sky;
    c2d.fillRect(0, 0, W, H);

    // 闪烁星辰
    c2d.fillStyle = "rgba(255,255,255,0.55)";
    for (let i = 0; i < 28; i++) {
      const sx = (i * 97) % W;
      const sy = ((i * 61) % (H - 80));
      c2d.fillRect(sx, sy, i % 3 === 0 ? 2 : 1.3, i % 3 === 0 ? 2 : 1.3);
    }

    // 子弹时间 / 侧风可视化提示
    if (sim.slowMoTicks > 0) {
      const rem = (sim.slowMoTicks / 60).toFixed(1);
      c2d.fillStyle = "rgba(56, 189, 248, 0.22)";
      c2d.fillRect(0, 0, W, 30);
      c2d.fillStyle = "#7dd3fc";
      c2d.font = "900 12px system-ui, sans-serif";
      c2d.textAlign = "center";
      c2d.fillText(`⏱️ ${zh ? "子弹时间慢放 · 侧风暂停" : "SLOW-MO · ZERO WIND"} ${rem}s`, W / 2, 19);
    } else if (Math.abs(sim.wind) > 0.1) {
      c2d.fillStyle = "rgba(147, 197, 253, 0.85)";
      c2d.font = "900 12px system-ui, sans-serif";
      c2d.textAlign = "right";
      c2d.fillText(
        `💨 ${zh ? "午夜侧风" : "Wind"} ${sim.wind > 0 ? "→→" : "←←"} ${Math.abs(sim.wind).toFixed(1)}`,
        W - 14,
        28
      );
    }
    if (sim.autoPerfectReady) {
      c2d.fillStyle = "#fde047";
      c2d.font = "900 11.5px system-ui, sans-serif";
      c2d.textAlign = "left";
      c2d.fillText(`🧲 ${zh ? "下箱必 PERFECT" : "AUTO-PERFECT READY"}`, 14, sim.slowMoTicks > 0 ? 48 : 28);
    }

    // 世界坐标系（随 cameraY 向上平移）
    c2d.save();
    c2d.translate(0, -sim.cameraY);

    // 地面
    c2d.fillStyle = "#1e293b";
    c2d.fillRect(0, GROUND_Y, W, 60);
    c2d.fillStyle = "#f5c542";
    c2d.fillRect(0, GROUND_Y, W, 3);

    // 绘制已堆叠的古董塔
    for (const blk of sim.stack) {
      const bx = blk.x + (blk.isBase ? 0 : swayOffset);
      drawCrateBlock(c2d, bx, blk.y, blk.w, blk.h, blk.floor, blk.gold, blk.isBase, imgList[blk.artIdx]?.img);
    }

    // 绘制下落中的文物箱
    if (sim.falling) {
      const f = sim.falling;
      drawCrateBlock(c2d, f.x, f.y, f.w, f.h, f.floor, f.gold, false, imgList[f.artIdx]?.img);
    }

    // 绘制摆锤吊钩 + 待放箱
    if (!sim.gameOver && !sim.falling) {
      const tip = getCraneTip();
      c2d.strokeStyle = "#94a3b8";
      c2d.lineWidth = 3;
      c2d.beginPath();
      c2d.moveTo(tip.pivotX, tip.pivotY);
      c2d.lineTo(tip.x, tip.y);
      c2d.stroke();

      const nextFloor = sim.floor + 1;
      drawCrateBlock(
        c2d,
        tip.x,
        tip.y + BLOCK_H / 2,
        sim.curW,
        BLOCK_H,
        nextFloor,
        nextFloor % 5 === 0,
        false,
        imgList[nextFloor % Math.max(1, imgList.length)]?.img
      );
    }

    // 切块坠落碎片
    for (const d of sim.debris) {
      c2d.save();
      c2d.translate(d.x, d.y);
      c2d.rotate(d.rot);
      c2d.fillStyle = d.color;
      c2d.fillRect(-d.w / 2, -d.h / 2, d.w, d.h);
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
      c2d.strokeStyle = "rgba(0,0,0,0.85)";
      c2d.lineWidth = 3;
      c2d.strokeText(f.txt, f.x, f.y);
      c2d.fillStyle = f.color;
      c2d.fillText(f.txt, f.x, f.y);
      c2d.restore();
    }

    c2d.restore();
    c2d.restore();
    requestAnimationFrame(step);
  };

  requestAnimationFrame(step);
}

function drawCrateBlock(c2d, cx, cy, w, h, floor, isGold, isBase, img) {
  c2d.save();
  const x = cx - w / 2;
  const y = cy - h / 2;
  const grad = c2d.createLinearGradient(x, y, x, y + h);
  if (isBase) {
    grad.addColorStop(0, "#475569");
    grad.addColorStop(1, "#1e293b");
  } else if (isGold) {
    grad.addColorStop(0, "#fbbf24");
    grad.addColorStop(1, "#b45309");
  } else {
    grad.addColorStop(0, "#253459");
    grad.addColorStop(1, "#131c33");
  }
  c2d.fillStyle = grad;
  c2d.beginPath();
  c2d.roundRect(x, y, w, h, 7);
  c2d.fill();

  c2d.lineWidth = isGold ? 2.5 : 1.8;
  c2d.strokeStyle = isGold ? "#fef08a" : isBase ? "#94a3b8" : "#60a5fa";
  c2d.stroke();

  if (!isBase && img && img.complete && img.naturalWidth > 0 && w >= 56) {
    const pad = 4;
    const iw = h - pad * 2;
    c2d.save();
    c2d.beginPath();
    c2d.roundRect(x + pad, y + pad, iw, iw, 4);
    c2d.clip();
    c2d.drawImage(img, x + pad, y + pad, iw, iw);
    c2d.restore();
  }

  c2d.fillStyle = isGold ? "#111" : "#f8fafc";
  c2d.font = "900 12px system-ui, sans-serif";
  c2d.textAlign = "center";
  c2d.textBaseline = "middle";
  c2d.fillText(isBase ? "THE MET FOUNDATION" : `${isGold ? "👑 " : ""}#${floor}F`, cx + (!isBase && w >= 56 ? 14 : 0), cy);
  c2d.restore();
}
