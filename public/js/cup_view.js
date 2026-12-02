// 🏆 V1.4 每周/周末主题规则杯赛（草根地摊杯 / 掌心暗器杯 / 上古神仙杯 / 巨兽碰撞杯 + 独立杯赛周榜 + 3 胜送木箱）
import { apiGet, apiPost, boutCombatHintHtml } from "./api.js";
import { describeArtifact, openArtifactDossierModal } from "./artifact_dossier.js";
import { playCardFlip, playJackpot } from "./duel_sfx.js";
import { esc, sizeBadge, yearLabel } from "./i18n.js";

let cupState = null;
let myCup = null;
let lastMatch = null;
let busy = false;

export async function renderCupView(root, ctx, forceReload = true) {
  const zh = ctx.lang === "zh";
  const p = ctx.profile || {};

  if (forceReload || !cupState) {
    root.innerHTML = `<div class="panel">${zh ? "正在加载本周主题规则杯赛…" : "Loading Weekly Theme Cup…"}</div>`;
    const res = await apiGet("/api/v1/cup");
    if (!res.ok) {
      root.innerHTML = `<div class="panel">${esc(res.data.error || "Failed to load Theme Cup")}</div>`;
      return;
    }
    cupState = res.data.cup;
    myCup = res.data.my_cup || p.cup;
  }

  const c = cupState;
  const mc = myCup || p.cup || { plays_left_today: 5, plays_limit_daily: 5, wins_week: 0, milestone_target: 3, can_claim_milestone: false, milestone_claimed: false };
  const th = c.theme;

  root.innerHTML = `
    <div class="panel" style="border-color:rgba(245,197,66,.6);background:linear-gradient(160deg,rgba(245,197,66,.12),#111726 65%)">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px">
            <span class="badge tier-UR">🏆 ${esc(c.week)} ${zh ? "限时主题杯赛" : "WEEKLY THEME CUP"}</span>
            <span class="badge">${zh ? `我的合规馆藏：${c.eligible_owned_count} 张` : `Eligible in Vault: ${c.eligible_owned_count}`}</span>
          </div>
          <h3 style="margin:4px 0;font-size:20px;color:var(--gold)">${th.icon} ${esc(zh ? th.name_zh : th.name_en)}</h3>
          <div style="font-size:13px;color:#dbeafe">${esc(zh ? th.desc_zh : th.desc_en)}</div>
          <div style="font-size:11px;color:var(--muted);margin-top:4px">
            ${zh ? "胜 +3 积分 +35 金粉 · 负 +1 积分 +15 金粉 · 馆藏不足 3 张时自动免费配发主题租借卡，全员 0 门槛参赛！" : "Win +3 pts / +35 Dust · Loss +1 pt / +15 Dust · Free theme loaner cards auto-fill if you own <3!"}
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;align-items:flex-end">
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <span class="pill gold">🎟️ ${zh ? `今日剩余 ${mc.plays_left_today}/${mc.plays_limit_daily} 场` : `${mc.plays_left_today}/${mc.plays_limit_daily} Left Today`}</span>
            <span class="pill">🏅 ${zh ? `本周胜场 ${mc.wins_week}/${mc.milestone_target}` : `Weekly Wins ${mc.wins_week}/${mc.milestone_target}`}</span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${mc.can_claim_milestone ? `<button class="btn" id="btnCupClaimMs" style="background:var(--green);color:#042410">🎁 ${zh ? "领本周 3 胜宝箱 (+1箱 +80金粉)" : "Claim 3-Win Chest (+1 Crate)"}</button>` : ""}
            ${mc.milestone_claimed ? `<span class="badge" style="color:var(--green);padding:6px 10px">✅ ${zh ? "本周 3 胜宝箱已领" : "3-Win Chest Claimed"}</span>` : ""}
            <button class="btn" id="btnCupPlay" ${mc.plays_left_today <= 0 || busy ? "disabled" : ""}>
              ⚔️ ${mc.plays_left_today > 0 ? (zh ? "立即开打主题杯赛！" : "Play Theme Cup Match!") : (zh ? "今日 5 场已打满" : "5/5 Daily Limit")}
            </button>
          </div>
        </div>
      </div>
    </div>

    ${lastMatch ? `
      <div class="panel" style="border-color:${lastMatch.match_win ? "var(--green)" : "rgba(255,93,93,.55)"}">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
          <strong style="font-size:17px;color:${lastMatch.match_win ? "#4ade80" : "#ff6b6b"}">
            ${lastMatch.match_win ? (zh ? `🏆 杯赛胜利！${lastMatch.player_wins} — ${lastMatch.opp_wins}` : `🏆 CUP VICTORY! ${lastMatch.player_wins} — ${lastMatch.opp_wins}`) : (zh ? `💀 惜败！${lastMatch.player_wins} — ${lastMatch.opp_wins}` : `💀 DEFEATED! ${lastMatch.player_wins} — ${lastMatch.opp_wins}`)}
          </strong>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <span class="badge tier-UR">+${lastMatch.points_gained} ${zh ? "杯赛积分" : "Cup Pts"}</span>
            <span class="badge" style="color:var(--gold)">+${lastMatch.dust_gained} ✨ ${zh ? "金粉" : "Dust"}</span>
            ${lastMatch.loaner_used ? `<span class="badge">🏛️ ${zh ? `含 ${lastMatch.loaner_used} 张租借卡` : `${lastMatch.loaner_used} loaner(s)`}</span>` : ""}
          </div>
        </div>
        <div class="gt-enemy-grid">
          ${lastMatch.bouts.map((rd, idx) => `
            <div style="background:#0e1422;border:1px solid ${rd.sim.aWins ? "rgba(63,185,80,.5)" : "rgba(255,93,93,.5)"};border-radius:10px;padding:10px;font-size:12px">
              <div style="display:flex;justify-content:space-between;margin-bottom:6px">
                <strong style="color:var(--gold)">${zh ? `第 ${rd.slot} 场` : `Bout ${rd.slot}`}</strong>
                <strong style="color:${rd.sim.aWins ? "#4ade80" : "#ff6b6b"}">${rd.sim.aWins ? (zh ? "✅ 胜" : "✅ WIN") : (zh ? "❌ 负" : "❌ LOSS")}</strong>
              </div>
              <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
                <img src="${esc(rd.player.img_url)}" style="width:44px;height:44px;object-fit:contain;background:#070a12;border-radius:6px" />
                <div style="min-width:0;flex:1">
                  <div style="font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(rd.player.short_title)}</div>
                  <div style="font-size:11px;color:var(--muted)">${sizeBadge(rd.player.max_dim_cm, ctx.lang)} · ${esc(yearLabel(rd.player.year_display, ctx.lang))}</div>
                </div>
              </div>
              <div style="font-size:11px;color:var(--muted)">vs ${esc(rd.opp.short_title.slice(0, 26))} (${sizeBadge(rd.opp.max_dim_cm, ctx.lang)})</div>
              ${boutCombatHintHtml(rd.sim, ctx.lang)}
              <button class="card-info-btn" data-cup-info="${idx}">📖 ${zh ? "查看己方文物百科" : "Inspect Card"}</button>
            </div>`).join("")}
        </div>
      </div>` : ""}

    <div class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <strong style="color:var(--gold)">🏅 ${zh ? `本周主题杯赛天梯 Top 20 (${c.week})` : `Weekly Cup Standings Top 20 (${c.week})`}</strong>
        <span style="font-size:11px;color:var(--muted)">${zh ? "每周自动轮换新主题规则" : "Rotates to a new theme every week"}</span>
      </div>
      ${c.standings?.length ? `
        <div class="lb-list">
          ${c.standings.map((s) => `
            <div class="lb-row ${s.rank <= 3 ? `top-${s.rank}` : ""}">
              <div class="lb-rank">${s.rank === 1 ? "🥇" : s.rank === 2 ? "🥈" : s.rank === 3 ? "🥉" : `#${s.rank}`}</div>
              <div class="lb-player">
                <strong>${esc(s.display_name)}</strong>
                ${s.oopbuy_bound ? `<span class="badge" style="color:var(--green)">☁️ Oopbuy</span>` : ""}
                <span style="font-size:11px;color:var(--muted)">${s.wins}${zh ? "胜" : "W"} ${s.losses}${zh ? "负" : "L"} · 🔥${s.best_streak}</span>
              </div>
              <div class="lb-metric"><strong style="color:var(--gold)">${s.points} ${zh ? "分" : "pts"}</strong></div>
            </div>`).join("")}
        </div>
      ` : `<div style="font-size:12px;color:var(--muted);padding:12px;text-align:center">${zh ? "本周主题杯赛刚刚开赛——打完第 1 场抢占周榜 #1！" : "Weekly Cup just opened — play Match 1 to claim #1!"}</div>`}
    </div>`;

  if (lastMatch) {
    root.querySelectorAll("[data-cup-info]").forEach((btn) => {
      btn.onclick = () => {
        const rd = lastMatch.bouts[Number(btn.dataset.cupInfo)];
        if (rd?.player) openArtifactDossierModal(rd.player, ctx);
      };
    });
  }

  const playBtn = root.querySelector("#btnCupPlay");
  if (playBtn) {
    playBtn.onclick = async () => {
      if (busy) return;
      busy = true;
      playBtn.disabled = true;
      const res = await apiPost("/api/v1/cup", { action: "play" });
      busy = false;
      if (!res.ok) {
        playBtn.disabled = false;
        return ctx.toast(res.data.error || "Cup match failed");
      }
      lastMatch = res.data;
      cupState.standings = res.data.standings || cupState.standings;
      if (res.data.profile) {
        ctx.setProfile(res.data.profile);
        myCup = res.data.profile.cup;
      }
      if (res.data.match_win) playJackpot(false);
      else playCardFlip(1);
      renderCupView(root, ctx, false);
    };
  }

  const claimBtn = root.querySelector("#btnCupClaimMs");
  if (claimBtn) {
    claimBtn.onclick = async () => {
      const res = await apiPost("/api/v1/cup", { action: "claim_reward" });
      if (!res.ok) return ctx.toast(res.data.error || "Claim failed");
      if (res.data.profile) {
        ctx.setProfile(res.data.profile);
        myCup = res.data.profile.cup;
      }
      playJackpot(true);
      ctx.toast(zh ? "🎁 本周 3 胜杯赛宝箱已领取：+1 免费木箱 + 80 金粉！" : "🎁 Weekly 3-Win Cup Chest claimed!");
      renderCupView(root, ctx, false);
    };
  }
}
