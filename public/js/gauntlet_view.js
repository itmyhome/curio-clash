// 🏰 玩法 3：闭馆夜巡 · 7 层 Roguelike 轮抽爬塔（全库 UR 3选1轮抽 + 血量跨层继承 + 7大奇葩圣物 + 第7层红木箱大奖）
import { apiPost, attachHoloTilt, boutCombatHintHtml, cardCombatHintHtml } from "./api.js";
import { describeArtifact, openArtifactDossierModal } from "./artifact_dossier.js";
import { playCardFlip, playJackpot } from "./duel_sfx.js";
import { deptLabel, esc, fmtCm, sizeBadge, yearLabel } from "./i18n.js";

let currentRun = null;
let loadedOnce = false;
let selectedOrder = []; // 本层出战顺位 iid 列表（最多 3 张存活卡）
let busy = false;

function renderTowerStepper(curFloor, phase, zh) {
  return `
    <div class="gt-tower">
      ${[1, 2, 3, 4, 5, 6, 7].map((f) => {
        const done = phase === "victory" || f < curFloor || (phase === "relic" && f === curFloor);
        const active = phase === "floor" && f === curFloor;
        return `
          <div class="gt-step ${done ? "done" : ""} ${active ? "active" : ""} ${f === 7 ? "boss" : ""}">
            <div style="font-size:11px;font-weight:900">${f === 7 ? "👑 7F" : `${f}F`}</div>
            <div style="font-size:10px;opacity:.85">${f === 7 ? "BOSS" : (done ? "✓" : active ? (zh ? "激战" : "NOW") : "·")}</div>
          </div>`;
      }).join("")}
    </div>`;
}

function renderRelicsBar(relics, zh) {
  if (!relics || !relics.length) {
    return `<div style="font-size:11px;color:var(--muted)">${zh ? "🎒 已携带圣物：暂无（打赢每层防线后 3 选 1 获取奇葩夜班 Buff）" : "🎒 Active Relics: None yet (pick 1 of 3 quirky relics after each floor)"}</div>`;
  }
  return `
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
      <span style="font-size:11px;color:var(--gold);font-weight:800">🎒 ${zh ? "已激活圣物：" : "Active Relics:"}</span>
      ${relics.map((r) => `
        <span class="badge tier-UR" title="${esc(zh ? r.desc_zh : r.desc_en)}">
          ${r.icon} ${esc(zh ? r.name_zh : r.name_en)}
        </span>`).join("")}
    </div>`;
}

export async function renderGauntletView(root, ctx, modeSwitcherHtml = "") {
  const p = ctx.profile || {};
  const gt = p.gauntlet || { best_floor: 0, total_clears: 0, weekly_grand_left: 2, weekly_clear_limit: 2, daily_dust: 0, daily_dust_cap: 150 };
  const zh = ctx.lang === "zh";

  if (!loadedOnce) {
    loadedOnce = true;
    root.innerHTML = `${modeSwitcherHtml}<div class="panel">${zh ? "正在同步 7 层夜巡爬塔进度…" : "Loading 7-Floor Roguelike Gauntlet…"}</div>`;
    const res = await apiPost("/api/v1/gauntlet", { action: "state" });
    if (res.ok) {
      currentRun = res.data.run || null;
      if (res.data.profile) ctx.setProfile(res.data.profile);
    }
  }

  const headerHtml = `
    ${modeSwitcherHtml}
    <div class="panel" style="border-color:rgba(192,132,252,.5);margin-bottom:12px">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <div>
          <h3 style="margin:0 0 3px;color:#d8b4fe">🏰 ${zh ? "闭馆夜巡 · 7 层 Roguelike 轮抽爬塔" : "After-Hours Gauntlet · 7-Floor Roguelike Draft"}</h3>
          <div style="font-size:12px;color:var(--muted)">
            ${zh
              ? "零门槛开局全库 2.4 万真文物 3 选 1 轮抽 5 次（首轮必出 UR！）· 血量跨层继承 · 每层 3 选 1 奇葩圣物 Buff · 通关第 7 层爆高闪红木箱！"
              : "Draft 5 real artifacts from all 24k (Round 1 guarantees UR!) · Persistent HP across 7 floors · Pick quirky Relics · Clear 7F for Mahogany Crate!"}
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <span class="pill gold">💎 ${zh ? `本周通关大奖 ${gt.weekly_grand_left}/${gt.weekly_clear_limit}` : `Weekly Grand ${gt.weekly_grand_left}/${gt.weekly_clear_limit}`}</span>
          <span class="pill">🏔️ ${zh ? `最高 ${gt.best_floor}/7 层` : `Best ${gt.best_floor}/7F`}</span>
          <span class="pill">✨ ${zh ? `今日保底 ${gt.daily_dust}/${gt.daily_dust_cap}` : `Daily Dust ${gt.daily_dust}/${gt.daily_dust_cap}`}</span>
        </div>
      </div>
    </div>`;

  // 1. 大厅态（无活跃局）
  if (!currentRun) {
    root.innerHTML = `
      ${headerHtml}
      <div class="panel" style="text-align:center;padding:24px 16px">
        <div style="font-size:44px;margin-bottom:6px">🏰 🔦 🧴 👑</div>
        <h2 style="margin:0 0 8px;color:var(--gold)">${zh ? "7 层博物馆夜巡 · 全库 UR 免费轮抽" : "7-Floor Night Patrol · Free Full-Catalog Draft"}</h2>
        <p style="max-width:660px;margin:0 auto 16px;font-size:13px;color:var(--muted);line-height:1.65">
          ${zh
            ? "不看你仓库有多少卡——开局直接从全库 24,081 件真实文物中 3 选 1 轮抽 5 张组成临时夜巡小队（第 1 轮必出全服 UR！）。每打赢 1 层挑选强力圣物（502 强力胶复活队友、劣质皮尺把 Boss 缩成 1.5cm！），连破 7 层领 +1 高闪红木箱 + 150 金粉！"
            : "Zero collection required — draft 5 real artifacts from all 24,081 cards (Round 1 guarantees UR!). Survive 7 floors with persistent HP, stack wild museum relics (502 Superglue revive, Rigged Tape shrinks Boss to 1.5cm!), and clear 7F for +1 Mahogany Crate + 150 Dust!"}
        </p>
        ${renderTowerStepper(0, "lobby", zh)}
        <div style="margin-top:18px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
          <button class="btn" id="btnStartGauntlet" style="padding:11px 26px;font-size:15px">
            🏰 ${zh ? "开始 7 层夜巡轮抽（免费无限挑战）" : "Start 7-Floor Draft Run (Free)"}
          </button>
        </div>
      </div>`;

    root.querySelector("#btnStartGauntlet").onclick = async () => {
      if (busy) return;
      busy = true;
      const res = await apiPost("/api/v1/gauntlet", { action: "start" });
      busy = false;
      if (!res.ok) return ctx.toast(res.data.error || "Failed to start gauntlet");
      currentRun = res.data.run;
      selectedOrder = [];
      if (res.data.profile) ctx.setProfile(res.data.profile);
      playCardFlip(3);
      renderGauntletView(root, ctx, modeSwitcherHtml);
    };
    return;
  }

  // 2. 轮抽阶段（5 轮 3 选 1）
  if (currentRun.phase === "draft") {
    root.innerHTML = `
      ${headerHtml}
      <div class="panel">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px">
          <div>
            <strong style="font-size:17px;color:var(--gold)">
              ✨ ${zh ? `夜巡小队轮抽 · 第 ${currentRun.draft_step + 1} / ${currentRun.draft_total} 轮（3 选 1）` : `Squad Draft · Pick ${currentRun.draft_step + 1} / ${currentRun.draft_total} (Choose 1 of 3)`}
            </strong>
            <div style="font-size:12px;color:var(--muted)">
              ${currentRun.draft_step === 0
                ? (zh ? "🌟 首轮必出全服 UR 镇馆领袖！点击卡片直接征召入队，或点「文物介绍」先看百科" : "🌟 Round 1 guarantees a UR leader! Click a card to recruit into your patrol squad.")
                : (zh ? "建议兼顾巨物坦克 + 微型掌心刺客，应对 7 层不同防线！" : "Mix giant tanks and tiny palm assassins to counter all 7 floors!")}
            </div>
          </div>
          <button class="btn danger sm" id="btnAbandonGt">🏳️ ${zh ? "重开轮抽" : "Restart"}</button>
        </div>

        <div class="gt-draft-grid">
          ${currentRun.draft_options.map((c) => {
            const info = describeArtifact(c, ctx.lang);
            return `
              <div class="card clickable holo-card tier-${esc(c.tier)}" data-draft-iid="${c.iid}">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">
                  <span class="badge tier-${esc(c.tier)}">${c.iconic ? "⭐ " : ""}${esc(c.tier)}</span>
                  <span style="font-size:11px;color:var(--muted)">${esc(yearLabel(c.year_display, ctx.lang))}</span>
                </div>
                <img src="${esc(c.img_url)}" alt="${esc(c.short_title)}" style="height:175px" />
                <div class="title">${esc(c.short_title)}</div>
                <div class="card-blurb">${esc(zh ? info.shortTagZh : info.shortTagEn)}</div>
                <div class="meta">
                  <span class="badge">${sizeBadge(c.max_dim_cm, ctx.lang)}</span>
                  <span class="badge">${esc(deptLabel(c.department, ctx.lang))}</span>
                </div>
                <div class="stat-strip" style="margin-top:7px">
                  <span class="st-hp">❤️ ${c.hp}</span>
                  <span class="st-atk">⚔️ ${c.atk}</span>
                  <span class="st-crit">⚡ ${c.crit}%</span>
                </div>
                ${cardCombatHintHtml(c, ctx.lang)}
                <div style="display:flex;gap:6px;margin-top:9px">
                  <button class="btn sm" style="flex:1">✨ ${zh ? "征召入队" : "Recruit"}</button>
                  <button class="card-info-btn" data-gt-info="${c.iid}" style="width:auto;margin-top:0">📖</button>
                </div>
              </div>`;
          }).join("")}
        </div>

        ${currentRun.squad.length ? `
          <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">
            <div style="font-size:12px;color:var(--gold);font-weight:800;margin-bottom:6px">
              🏛️ ${zh ? `已征召小队成员 (${currentRun.squad.length}/${currentRun.draft_total})` : `Recruited Squad (${currentRun.squad.length}/${currentRun.draft_total})`}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${currentRun.squad.map((m) => `
                <span class="badge tier-${esc(m.tier)}" style="padding:5px 9px">
                  ${esc(m.tier)} · ${esc(m.short_title.slice(0, 18))} (❤️${m.max_hp})
                </span>`).join("")}
            </div>
          </div>` : ""}
      </div>`;

    attachHoloTilt(root);
    root.querySelectorAll("[data-gt-info]").forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const card = currentRun.draft_options.find((x) => x.iid === Number(b.dataset.gtInfo));
        if (card) openArtifactDossierModal(card, ctx);
      };
    });
    root.querySelectorAll("[data-draft-iid]").forEach((el) => {
      el.onclick = async () => {
        if (busy) return;
        busy = true;
        const res = await apiPost("/api/v1/gauntlet", { action: "draft", iid: Number(el.dataset.draftIid) });
        busy = false;
        if (!res.ok) return ctx.toast(res.data.error || "Draft failed");
        currentRun = res.data.run;
        selectedOrder = [];
        if (res.data.profile) ctx.setProfile(res.data.profile);
        playCardFlip(2);
        renderGauntletView(root, ctx, modeSwitcherHtml);
      };
    });
    root.querySelector("#btnAbandonGt").onclick = async () => {
      await apiPost("/api/v1/gauntlet", { action: "abandon" });
      currentRun = null;
      selectedOrder = [];
      renderGauntletView(root, ctx, modeSwitcherHtml);
    };
    return;
  }

  // 3. 战后 3 选 1 奇葩圣物阶段
  if (currentRun.phase === "relic") {
    root.innerHTML = `
      ${headerHtml}
      <div class="panel" style="border-color:var(--gold)">
        ${renderTowerStepper(currentRun.floor, "relic", zh)}
        <div style="text-align:center;margin:14px 0">
          <div style="font-size:22px;font-weight:950;color:#4ade80">
            🎉 ${zh ? `成功攻破第 ${currentRun.floor} 层防线！挑选 1 件奇葩夜班圣物进入第 ${currentRun.floor + 1} 层` : `Floor ${currentRun.floor} Cleared! Pick 1 Relic for Floor ${currentRun.floor + 1}`}
          </div>
          <div style="font-size:12px;color:var(--muted);margin-top:4px">${renderRelicsBar(currentRun.relics, zh)}</div>
        </div>

        <div class="gt-relic-grid">
          ${currentRun.relic_options.map((r) => `
            <div class="gt-relic-card" data-pick-relic="${esc(r.id)}" role="button" tabindex="0">
              <div style="font-size:38px;margin-bottom:6px">${r.icon}</div>
              <div style="font-weight:900;font-size:15px;color:var(--gold)">${esc(zh ? r.name_zh : r.name_en)}</div>
              <div style="font-size:12px;color:#cbd5e1;margin:8px 0 12px;line-height:1.5">${esc(zh ? r.desc_zh : r.desc_en)}</div>
              <button class="btn sm" style="width:100%">✨ ${zh ? "装备并进下一层" : "Claim & Ascend"}</button>
            </div>`).join("")}
        </div>

        ${currentRun.last_bouts?.length ? `
          <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">
            <div style="font-size:12px;color:var(--muted);margin-bottom:6px">📜 ${zh ? "刚结束的本层 3 路战况：" : "Previous Floor Bouts:"}</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px">
              ${currentRun.last_bouts.map((b) => `
                <div style="background:#0e1422;border:1px solid ${b.aWins ? "rgba(63,185,80,.45)" : "rgba(255,93,93,.45)"};border-radius:8px;padding:8px 10px;font-size:12px">
                  <strong style="color:${b.aWins ? "#4ade80" : "#ff6b6b"}">${b.aWins ? "✅ 胜" : "💀 阵亡"} · ${zh ? `第 ${b.slot} 路` : `Lane ${b.slot}`}</strong>
                  <div style="margin-top:3px">${esc(b.player?.short_title?.slice(0, 22) || "")} (${zh ? `余血 ${b.hpAfter}` : `${b.hpAfter} HP`})</div>
                  <div style="color:var(--muted)">vs ${esc(b.enemy?.short_title?.slice(0, 22) || "")}</div>
                  ${boutCombatHintHtml(b, ctx.lang)}
                </div>`).join("")}
            </div>
          </div>` : ""}
      </div>`;

    root.querySelectorAll("[data-pick-relic]").forEach((el) => {
      el.onclick = async () => {
        if (busy) return;
        busy = true;
        const res = await apiPost("/api/v1/gauntlet", { action: "relic", relic_id: el.dataset.pickRelic });
        busy = false;
        if (!res.ok) return ctx.toast(res.data.error || "Relic pick failed");
        currentRun = res.data.run;
        selectedOrder = [];
        if (res.data.profile) ctx.setProfile(res.data.profile);
        playJackpot(false);
        ctx.toast(zh ? `✨ 已获得圣物「${res.data.picked_relic?.name_zh}」，进入第 ${currentRun.floor} 层！` : `✨ Equipped ${res.data.picked_relic?.name_en}!`);
        renderGauntletView(root, ctx, modeSwitcherHtml);
      };
    });
    return;
  }

  // 4. 结算阶段（通关第 7 层 / 中途阵亡）
  if (currentRun.phase === "victory" || currentRun.phase === "defeat") {
    const win = currentRun.phase === "victory";
    const rw = currentRun.last_reward || {};
    root.innerHTML = `
      ${headerHtml}
      <div class="panel" style="border-color:${win ? "var(--gold)" : "rgba(255,93,93,.6)"};text-align:center;padding:24px 16px">
        ${renderTowerStepper(currentRun.floor, currentRun.phase, zh)}
        <div style="font-size:48px;margin:12px 0 6px">${win ? "👑🏆💎" : "💀🔦"}</div>
        <h2 style="margin:0 0 8px;color:${win ? "var(--gold)" : "#ff6b6b"}">
          ${win
            ? (zh ? "👑 传奇通关！你打穿了 7 层闭馆博物馆终极防线！" : "👑 LEGENDARY CLEAR! All 7 Museum Floors Conquered!")
            : (zh ? `💀 夜巡止步第 ${currentRun.floor} 层防线` : `💀 Patrol Defeated on Floor ${currentRun.floor}`)}
        </h2>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin:12px 0">
          ${rw.mahogany_crates ? `<span class="badge tier-UR" style="font-size:14px;padding:6px 12px">💎 +${rw.mahogany_crates} ${zh ? "高闪红木精选箱" : "Mahogany Crate"}</span>` : ""}
          ${rw.dust ? `<span class="badge" style="font-size:14px;padding:6px 12px;color:var(--gold)">✨ +${rw.dust} ${zh ? "修复金粉已到账" : "Dust Claimed"}</span>` : ""}
        </div>
        <div style="margin:12px auto;max-width:720px">${renderRelicsBar(currentRun.relics, zh)}</div>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px">
          <button class="btn" id="btnGtNewRun">🔄 ${zh ? "开启新一轮 7 层轮抽" : "Start New 7F Draft"}</button>
          ${rw.mahogany_crates ? `<button class="btn blue" id="btnGtGoCrate">💎 ${zh ? "立刻去撬红木箱！" : "Open Mahogany Crate!"}</button>` : ""}
        </div>
      </div>`;

    root.querySelector("#btnGtNewRun").onclick = async () => {
      if (busy) return;
      busy = true;
      const res = await apiPost("/api/v1/gauntlet", { action: "start" });
      busy = false;
      if (!res.ok) return ctx.toast(res.data.error || "Failed");
      currentRun = res.data.run;
      selectedOrder = [];
      if (res.data.profile) ctx.setProfile(res.data.profile);
      renderGauntletView(root, ctx, modeSwitcherHtml);
    };
    const goCr = root.querySelector("#btnGtGoCrate");
    if (goCr) goCr.onclick = () => ctx.navigate("crates");
    return;
  }

  // 5. 楼层攻防战阶段（phase === "floor"）
  const aliveSquad = currentRun.squad.filter((m) => m.alive);
  const needCount = Math.min(3, aliveSquad.length);
  selectedOrder = selectedOrder.filter((id) => aliveSquad.some((m) => m.iid === id)).slice(0, needCount);
  const fi = currentRun.floor_info || {};
  const hasFakeRuler = (currentRun.relics || []).some((r) => r.id === "fake_ruler");

  root.innerHTML = `
    ${headerHtml}
    <div class="panel">
      ${renderTowerStepper(currentRun.floor, "floor", zh)}
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin:10px 0">
        <div>
          <strong style="font-size:16px;color:${fi.boss ? "var(--gold)" : "#fff"}">${esc(zh ? fi.name_zh : fi.name_en)}</strong>
          <div style="font-size:11px;color:var(--muted);margin-top:2px">
            ${zh ? `3 路对决赢下 ≥2 路即破层！注意：血量跨层继承，阵亡卡本局碎裂不可再用（获胜卡喘息回复 12% HP）` : `Win 2 of 3 lanes to clear! HP persists across floors (winners recover 12% HP, defeated cards shatter).`}
          </div>
        </div>
        <button class="btn danger sm" id="btnAbandonFloor">🏳️ ${zh ? "放弃本局" : "Abandon"}</button>
      </div>
      <div style="margin-bottom:12px">${renderRelicsBar(currentRun.relics, zh)}</div>
      ${hasFakeRuler ? `<div class="unlock-banner" style="margin-bottom:10px">📏 ${zh ? "「夜班劣质皮尺」已就绪：开战瞬间将把敌方最高血量守卫强行缩成 1.5cm（血量直接 −45%）！" : "Rigged Measuring Tape armed: Enemy's tankiest card will shrink to 1.5cm (−45% HP) on clash!"}</div>` : ""}

      <div style="font-size:12px;font-weight:800;color:#fca5a5;margin-bottom:6px">
        👹 ${zh ? "本层敌方 3 路守卫阵容（依次对应你的 1 / 2 / 3 号出战位）" : "Floor Guardians (Lanes 1 / 2 / 3)"}
      </div>
      <div class="gt-enemy-grid">
        ${currentRun.enemies.map((e, idx) => {
          const info = describeArtifact(e, ctx.lang);
          return `
            <div class="card tier-${esc(e.tier)}" style="border-color:${fi.boss && idx === 2 ? "var(--gold)" : "rgba(255,93,93,.45)"}">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                <span class="badge" style="background:#4a1c22;color:#fca5a5">${zh ? `第 ${idx + 1} 路` : `Lane ${idx + 1}`}${fi.boss && idx === 2 ? " · 👑BOSS" : ""}</span>
                <span class="badge tier-${esc(e.tier)}">${esc(e.tier)}</span>
              </div>
              <img src="${esc(e.img_url)}" alt="${esc(e.short_title)}" style="height:130px" />
              <div class="title" style="font-size:12px;min-height:32px">${esc(e.short_title)}</div>
              <div class="card-blurb">${esc(zh ? info.shortTagZh : info.shortTagEn)}</div>
              <div class="stat-strip" style="margin-top:4px">
                <span class="st-hp">❤️ ${e.hp}</span>
                <span class="st-atk">⚔️ ${e.atk}</span>
                <span class="st-crit">⚡ ${e.crit}%</span>
              </div>
              ${cardCombatHintHtml(e, ctx.lang)}
              <div style="font-size:11px;color:var(--muted);margin-top:4px">${sizeBadge(e.max_dim_cm, ctx.lang)}</div>
            </div>`;
        }).join("")}
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin:14px 0 8px">
        <strong style="font-size:13px;color:var(--gold)">
          🛡️ ${zh ? `点击选择 ${needCount} 张存活藏品按顺位迎战（已选 ${selectedOrder.length}/${needCount}）` : `Pick ${needCount} surviving cards in lane order (${selectedOrder.length}/${needCount})`}
        </strong>
        <div style="display:flex;gap:8px">
          <button class="btn sec sm" id="btnGtAutoPick">⚡ ${zh ? "一键顺位出战" : "Auto-Pick"}</button>
          <button class="btn" id="btnGtFight" ${selectedOrder.length === needCount && !busy ? "" : "disabled"}>
            ⚔️ ${zh ? `突袭第 ${currentRun.floor} 层！` : `Raid Floor ${currentRun.floor}!`}
          </button>
        </div>
      </div>

      <div class="grid5">
        ${currentRun.squad.map((m) => {
          const orderIdx = selectedOrder.indexOf(m.iid);
          const hpPct = Math.max(0, Math.min(100, Math.round((m.cur_hp / Math.max(1, m.max_hp)) * 100)));
          const info = describeArtifact(m, ctx.lang);
          return `
            <div class="card ${m.alive ? "clickable" : "banned"} tier-${esc(m.tier)} ${orderIdx >= 0 ? "selected" : ""}" data-squad-iid="${m.iid}">
              ${orderIdx >= 0 ? `<div class="order-tag">#${orderIdx + 1}</div>` : ""}
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                <span class="badge tier-${esc(m.tier)}">${esc(m.tier)}</span>
                <span style="font-size:11px;font-weight:800;color:${m.alive ? (hpPct > 45 ? "#4ade80" : "#facc15") : "#ff6b6b"}">
                  ${m.alive ? `❤️ ${m.cur_hp}/${m.max_hp}` : (zh ? "💀 碎裂" : "💀 KO")}
                </span>
              </div>
              <div style="height:5px;background:#0a0f1a;border-radius:999px;overflow:hidden;margin-bottom:6px">
                <div style="height:100%;width:${hpPct}%;background:${hpPct > 45 ? "#4ade80" : "#facc15"}"></div>
              </div>
              <img src="${esc(m.img_url)}" alt="${esc(m.short_title)}" style="height:120px" />
              <div class="title" style="font-size:12px;min-height:32px">${esc(m.short_title)}</div>
              <div class="card-blurb">${esc(zh ? info.shortTagZh : info.shortTagEn)}</div>
              <div class="meta">
                <span class="badge">${sizeBadge(m.max_dim_cm, ctx.lang)}</span>
                <span class="badge">⚔️${m.atk} · ⚡${m.crit}%</span>
              </div>
            </div>`;
        }).join("")}
      </div>
    </div>`;

  root.querySelectorAll("[data-squad-iid]").forEach((el) => {
    el.onclick = () => {
      const iid = Number(el.dataset.squadIid);
      const member = currentRun.squad.find((m) => m.iid === iid);
      if (!member || !member.alive) return;
      const pos = selectedOrder.indexOf(iid);
      if (pos >= 0) selectedOrder.splice(pos, 1);
      else if (selectedOrder.length < needCount) selectedOrder.push(iid);
      renderGauntletView(root, ctx, modeSwitcherHtml);
    };
  });

  root.querySelector("#btnGtAutoPick").onclick = () => {
    selectedOrder = aliveSquad.slice(0, needCount).map((m) => m.iid);
    renderGauntletView(root, ctx, modeSwitcherHtml);
  };

  root.querySelector("#btnAbandonFloor").onclick = async () => {
    await apiPost("/api/v1/gauntlet", { action: "abandon" });
    currentRun = null;
    selectedOrder = [];
    renderGauntletView(root, ctx, modeSwitcherHtml);
  };

  root.querySelector("#btnGtFight").onclick = async () => {
    if (busy || selectedOrder.length !== needCount) return;
    busy = true;
    const res = await apiPost("/api/v1/gauntlet", { action: "fight", order_iids: selectedOrder });
    busy = false;
    if (!res.ok) return ctx.toast(res.data.error || "Fight failed");
    currentRun = res.data.run;
    selectedOrder = [];
    if (res.data.profile) ctx.setProfile(res.data.profile);
    if (res.data.floor_cleared) playJackpot(currentRun.phase === "victory");
    else playCardFlip(0);
    renderGauntletView(root, ctx, modeSwitcherHtml);
  };
}
