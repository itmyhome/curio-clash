// 👹 V1.4 每日镇馆世界 Boss 全服共斗突袭战（全服共享 50,000 HP 血条 + 7 天轮换弱点 + 个人里程碑 + 全服击破宝箱 + 屠龙榜）
import { apiGet, apiPost, hydrateClientCards } from "./api.js";
import { describeArtifact, openArtifactDossierModal } from "./artifact_dossier.js";
import { playHit, playJackpot } from "./duel_sfx.js";
import { deptLabel, esc, sizeBadge } from "./i18n.js";

let bossData = null;
let myBoss = null;
let selectedIids = [];
let lastRaid = null;
let busy = false;

function matchesWeakness(card, weaknessId) {
  if (!card) return false;
  const f = Number(card.flags) || 0;
  if (weaknessId === "tiny_palm") return Number(card.max_dim_cm) < 10;
  if (weaknessId === "bce_ancient") return Number(card.year) < 0;
  if (weaknessId === "silk_road") return card.department === "Asian Art" || card.department === "Islamic Art";
  if (weaknessId === "armory_strike") return card.department === "Arms and Armor" || Boolean(f & (1 << 3));
  if (weaknessId === "orchestra_vessels") return Boolean(f & ((1 << 10) | (1 << 7)));
  if (weaknessId === "underdog_nr") return card.tier === "N" || card.tier === "R";
  if (weaknessId === "modern_1850") return Number(card.year) >= 1850;
  return false;
}

export async function renderBossView(root, ctx, forceReload = true) {
  const zh = ctx.lang === "zh";
  const p = ctx.profile || {};

  if (forceReload || !bossData) {
    root.innerHTML = `<div class="panel">${zh ? "正在连线今日镇馆世界 Boss 战况…" : "Loading Today's Global World Boss…"}</div>`;
    const res = await apiGet("/api/v1/boss");
    if (!res.ok) {
      root.innerHTML = `<div class="panel">${esc(res.data.error || "Failed to load World Boss")}</div>`;
      return;
    }
    bossData = res.data.boss;
    myBoss = res.data.my_boss || p.boss;
  }

  const b = bossData;
  const mb = myBoss || p.boss || { attempts_left: 3, attempts_limit: 3, damage_today: 0, claimed_milestones: [], kill_claimed_today: false };
  const wk = b.weakness;
  const bc = b.boss_card;
  const bInfo = describeArtifact(bc, ctx.lang);

  // 拉取玩家部分藏品用于选卡出战（优先展示命中今日弱点的藏品！）
  const ownedMap = await hydrateClientCards(p.owned_iids || []);
  const ownedList = (p.owned_iids || [])
    .map((id) => ownedMap.get(id))
    .filter(Boolean)
    .sort((a, b2) => {
      const wa = matchesWeakness(a, wk.id) ? 1 : 0;
      const wb = matchesWeakness(b2, wk.id) ? 1 : 0;
      if (wb !== wa) return wb - wa;
      return (b2.tier_idx || 0) - (a.tier_idx || 0) || b2.iid - a.iid;
    });

  const displayPool = ownedList.slice(0, 18);
  selectedIids = selectedIids.filter((id) => ownedMap.has(id)).slice(0, 3);
  if (!selectedIids.length && displayPool.length) {
    selectedIids = displayPool.slice(0, Math.min(3, displayPool.length)).map((c) => c.iid);
  }

  const canClaimKill = b.defeated && mb.attacks_used > 0 && !mb.kill_claimed_today;

  root.innerHTML = `
    <div class="panel" style="border-color:${b.defeated ? "var(--green)" : "rgba(255,93,93,.65)"};background:linear-gradient(160deg,rgba(127,29,29,.22),#111726 62%)">
      <div class="boss-hero-grid">
        <div class="boss-card-frame">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
            <span class="badge tier-UR">👹 ${zh ? "今日全服世界 Boss" : "DAILY WORLD BOSS"}</span>
            <span class="badge" style="color:var(--gold)">${esc(b.day)}</span>
          </div>
          <img src="${esc(bc.img_url)}" alt="${esc(bc.short_title)}" style="width:100%;height:190px;object-fit:contain;background:#070a12;border-radius:10px;display:block" />
          <div style="font-weight:900;font-size:15px;margin-top:8px;color:#fff">${esc(bc.short_title)}</div>
          <div style="font-size:11px;color:var(--gold);margin-top:2px">${esc(zh ? bInfo.shortTagZh : bInfo.shortTagEn)} · ${sizeBadge(bc.max_dim_cm, ctx.lang)}</div>
          <button class="card-info-btn" id="btnBossDossier" style="margin-top:8px">📖 ${zh ? "查看 Boss 文物档案" : "Inspect Boss Dossier"}</button>
        </div>

        <div style="display:flex;flex-direction:column;justify-content:space-between;gap:10px">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:6px">
              <strong style="font-size:18px;color:${b.defeated ? "#4ade80" : "#fca5a5"}">
                ${b.defeated ? (zh ? "🎉 今日镇馆 Boss 已被全服击破！" : "🎉 WORLD BOSS DEFEATED!") : (zh ? `❤️ 全服共享血条：${b.cur_hp.toLocaleString()} / ${b.max_hp.toLocaleString()} HP` : `❤️ Global HP: ${b.cur_hp.toLocaleString()} / ${b.max_hp.toLocaleString()}`)}
              </strong>
              <span class="badge">👥 ${b.raiders_count} ${zh ? "位馆长参战" : "Raiders"} · ⚔️ ${b.total_hits} ${zh ? "次突袭" : "Hits"}</span>
            </div>
            <div class="boss-hp-track">
              <div class="boss-hp-fill ${b.defeated ? "dead" : ""}" style="width:${b.hp_pct}%"></div>
            </div>

            <div class="boss-weakness-box">
              <div style="font-weight:900;font-size:14px;color:var(--gold)">${wk.icon} ${esc(zh ? wk.name_zh : wk.name_en)}（🔥 ×${wk.mult} ${zh ? "伤害" : "DMG"}）</div>
              <div style="font-size:12px;color:#dbeafe;margin-top:3px">${esc(zh ? wk.desc_zh : wk.desc_en)}</div>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:8px">
            ${(b.milestones || []).map((ms) => {
              const claimed = (mb.claimed_milestones || []).includes(ms.id);
              const ready = !claimed && mb.damage_today >= ms.target;
              return `
                <div style="background:#0e1422;border:1px solid ${ready ? "var(--gold)" : "var(--border)"};border-radius:10px;padding:9px 10px">
                  <div style="font-size:11px;color:var(--muted)">${zh ? `个人今日伤害 ≥ ${ms.target}` : `Daily DMG ≥ ${ms.target}`} (${Math.min(ms.target, mb.damage_today)}/${ms.target})</div>
                  <div style="font-weight:800;font-size:13px;color:var(--gold);margin:3px 0 6px">${esc(zh ? ms.label_zh : ms.label_en)}</div>
                  ${claimed
                    ? `<span class="badge" style="color:var(--green)">✅ ${zh ? "已领取" : "Claimed"}</span>`
                    : `<button class="btn sm" data-boss-ms="${ms.id}" ${ready ? "" : "disabled"} style="width:100%">${ready ? (zh ? "🎁 领取" : "🎁 Claim") : (zh ? "未达标" : "Locked")}</button>`}
                </div>`;
            }).join("")}
            <div style="background:#0e1422;border:1px solid ${canClaimKill ? "var(--green)" : "var(--border)"};border-radius:10px;padding:9px 10px">
              <div style="font-size:11px;color:var(--muted)">${zh ? "全服击破宝箱（参战即领）" : "Global Boss Kill Chest"}</div>
              <div style="font-weight:800;font-size:13px;color:#4ade80;margin:3px 0 6px">+1 📦 · +80 ✨</div>
              ${mb.kill_claimed_today
                ? `<span class="badge" style="color:var(--green)">✅ ${zh ? "已领击破奖" : "Claimed"}</span>`
                : `<button class="btn sm" id="btnBossClaimKill" ${canClaimKill ? "" : "disabled"} style="width:100%">${canClaimKill ? (zh ? "🎉 领击破大奖" : "🎉 Claim Kill Chest") : (zh ? "待全服击破" : "Boss Alive")}</button>`}
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <div style="font-size:12px;color:var(--muted)">
              🎟️ ${zh ? `今日突袭机会：<strong>${mb.attempts_left}/${mb.attempts_limit}</strong> · 我的今日总伤：<strong style="color:var(--gold)">${mb.damage_today}</strong>` : `Attempts: <strong>${mb.attempts_left}/${mb.attempts_limit}</strong> · My DMG: <strong style="color:var(--gold)">${mb.damage_today}</strong>`}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn sec sm" id="btnBossAutoPick">⚡ ${zh ? "自动选最强克制队" : "Auto Best Counter"}</button>
              <button class="btn" id="btnBossAttack" ${mb.attempts_left <= 0 || busy ? "disabled" : ""} style="background:linear-gradient(135deg,#f59e0b,#ef4444);color:#fff">
                ⚔️ ${mb.attempts_left > 0 ? (zh ? `发动突袭（+${selectedIids.length || 3}卡连击）` : "Launch Raid Attack!") : (zh ? "今日 3 次已用完" : "0/3 Left Today")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    ${lastRaid ? `
      <div class="panel" style="border-color:var(--gold)">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
          <strong style="font-size:16px;color:var(--gold)">
            💥 ${zh ? `本次突袭总计造成 ${lastRaid.damage_dealt} 点伤害！(+${lastRaid.base_dust} ✨ 金粉)` : `Raid Hit: ${lastRaid.damage_dealt} Total DMG! (+${lastRaid.base_dust} ✨ Dust)`}
            ${lastRaid.dealt_killing_blow ? (zh ? " 👑 你打出了全服终结一击！" : " 👑 KILLING BLOW!") : ""}
          </strong>
        </div>
        <div class="gt-enemy-grid">
          ${lastRaid.breakdown.map((it) => `
            <div style="background:#0e1422;border:1px solid ${it.hits_weakness ? "var(--gold)" : "var(--border)"};border-radius:10px;padding:10px;font-size:12px">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                <strong style="color:#fff">${esc(it.card.short_title.slice(0, 20))}</strong>
                <strong style="color:var(--gold);font-size:14px">💥 ${it.damage}</strong>
              </div>
              <div style="color:var(--muted)">
                ${it.hits_weakness ? `<span style="color:#4ade80;font-weight:800">🔥 ×${it.weakness_mult} ${zh ? "命中弱点" : "Weakness!"}</span>` : (zh ? "常规输出" : "Normal")}
                · ⚡ ${it.crits} ${zh ? "暴击" : "Crits"}
                ${it.ankle_bonus ? ` · 🦶 ${zh ? "钻缝+25%" : "Ankle+25%"}` : ""}
              </div>
            </div>`).join("")}
        </div>
      </div>` : ""}

    <div class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
        <strong style="color:var(--gold)">🛡️ ${zh ? `挑选 3 张出战藏品（已自动把命中今日弱点的藏品排在最前 · 新手不足 3 张自动补发租借卡）` : `Select 3 Raiders (Weakness counters sorted first · loaners auto-fill if <3)`}</strong>
        <span style="font-size:12px;color:var(--muted)">${zh ? `已选 ${selectedIids.length}/3` : `Selected ${selectedIids.length}/3`}</span>
      </div>
      ${displayPool.length ? `
        <div class="grid5">
          ${displayPool.map((c) => {
            const picked = selectedIids.includes(c.iid);
            const hitWk = matchesWeakness(c, wk.id);
            const info = describeArtifact(c, ctx.lang);
            return `
              <div class="card clickable tier-${esc(c.tier)} ${picked ? "selected" : ""}" data-boss-card="${c.iid}">
                ${picked ? `<div class="order-tag">✓</div>` : ""}
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:4px;padding-right:${picked ? "22px" : "0"}">
                  <div style="display:flex;gap:4px;align-items:center">
                    <span class="badge tier-${esc(c.tier)}">${esc(c.tier)}</span>
                    ${hitWk ? `<span class="badge" style="background:#5b4209;color:#fef08a;font-weight:900">🔥 ×${wk.mult}</span>` : ""}
                  </div>
                  ${!hitWk ? `<span style="font-size:10px;color:var(--muted)">${sizeBadge(c.max_dim_cm, ctx.lang)}</span>` : ""}
                </div>
                <img src="${esc(c.img_url)}" loading="lazy" alt="${esc(c.short_title)}" style="height:105px" />
                <div class="title" style="font-size:12px;min-height:30px">${esc(c.short_title)}</div>
                <div class="card-blurb">${esc(zh ? info.shortTagZh : info.shortTagEn)}</div>
              </div>`;
          }).join("")}
        </div>
      ` : `<div style="font-size:12px;color:var(--muted);padding:10px;background:#0e1422;border-radius:8px">${zh ? "你当前仓库尚无藏品，直接点击上方「发动突袭」将自动免费配发 3 张公开展柜租借卡参战！" : "No cards in vault yet — click Launch Raid Attack to auto-deploy 3 free loaner artifacts!"}</div>`}
    </div>

    <div class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <strong style="color:var(--gold)">🏆 ${zh ? "今日屠龙伤害榜 Top 20" : "Today's Top 20 Boss Slayers"}</strong>
        <span style="font-size:11px;color:var(--muted)">${zh ? "每日 UTC+8 00:00 刷新新 Boss 与新弱点" : "New Boss & Weakness daily at 00:00 UTC+8"}</span>
      </div>
      ${b.top_slayers?.length ? `
        <div class="lb-list">
          ${b.top_slayers.map((s) => `
            <div class="lb-row ${s.rank <= 3 ? `top-${s.rank}` : ""}">
              <div class="lb-rank">${s.rank === 1 ? "🥇" : s.rank === 2 ? "🥈" : s.rank === 3 ? "🥉" : `#${s.rank}`}</div>
              <div class="lb-player">
                <strong>${esc(s.display_name)}</strong>
                ${s.oopbuy_bound ? `<span class="badge" style="color:var(--green)">☁️ Oopbuy</span>` : ""}
                <span style="font-size:11px;color:var(--muted)">${s.hits} ${zh ? "次突袭" : "raids"}</span>
              </div>
              <div class="lb-metric"><strong style="color:var(--gold)">💥 ${s.damage.toLocaleString()}</strong></div>
            </div>`).join("")}
        </div>
      ` : `<div style="font-size:12px;color:var(--muted);padding:12px;text-align:center">${zh ? "今日还没有人向 Boss 发起冲锋——抢占首杀伤害榜 #1 吧！" : "No raiders yet today — claim the #1 Slayer spot!"}</div>`}
    </div>`;

  root.querySelector("#btnBossDossier").onclick = () => openArtifactDossierModal(bc, ctx);
  root.querySelectorAll("[data-boss-card]").forEach((el) => {
    el.onclick = () => {
      const id = Number(el.dataset.bossCard);
      const pos = selectedIids.indexOf(id);
      if (pos >= 0) selectedIids.splice(pos, 1);
      else if (selectedIids.length < 3) selectedIids.push(id);
      renderBossView(root, ctx, false);
    };
  });
  root.querySelector("#btnBossAutoPick").onclick = () => {
    selectedIids = displayPool.slice(0, Math.min(3, displayPool.length)).map((c) => c.iid);
    renderBossView(root, ctx, false);
  };
  root.querySelector("#btnBossAttack").onclick = async () => {
    if (busy) return;
    busy = true;
    const res = await apiPost("/api/v1/boss", { action: "attack", iids: selectedIids });
    busy = false;
    if (!res.ok) return ctx.toast(res.data.error || "Raid failed");
    bossData = res.data.boss;
    if (res.data.profile) {
      ctx.setProfile(res.data.profile);
      myBoss = res.data.profile.boss;
    }
    lastRaid = res.data;
    if (res.data.dealt_killing_blow) playJackpot(true);
    else playHit(true);
    ctx.toast(zh ? `💥 突袭命中！对世界 Boss 造成 ${res.data.damage_dealt} 伤害 (+15 金粉)` : `💥 Dealt ${res.data.damage_dealt} DMG to World Boss!`);
    renderBossView(root, ctx, false);
  };
  root.querySelectorAll("[data-boss-ms]").forEach((btn) => {
    btn.onclick = async () => {
      const res = await apiPost("/api/v1/boss", { action: "claim_milestone", milestone_id: btn.dataset.bossMs });
      if (!res.ok) return ctx.toast(res.data.error || "Claim failed");
      bossData = res.data.boss;
      if (res.data.profile) {
        ctx.setProfile(res.data.profile);
        myBoss = res.data.profile.boss;
      }
      playJackpot(false);
      ctx.toast(zh ? "🎁 个人伤害里程碑奖励已发放到账！" : "🎁 Boss Milestone claimed!");
      renderBossView(root, ctx, false);
    };
  });
  const killBtn = root.querySelector("#btnBossClaimKill");
  if (killBtn) {
    killBtn.onclick = async () => {
      const res = await apiPost("/api/v1/boss", { action: "claim_kill" });
      if (!res.ok) return ctx.toast(res.data.error || "Claim failed");
      bossData = res.data.boss;
      if (res.data.profile) {
        ctx.setProfile(res.data.profile);
        myBoss = res.data.profile.boss;
      }
      playJackpot(true);
      ctx.toast(zh ? "🎉 全服击破世界 Boss 宝箱已领取：+1 免费木箱 + 80 金粉！" : "🎉 World Boss Kill Chest claimed: +1 Crate + 80 Dust!");
      renderBossView(root, ctx, false);
    };
  }
}
