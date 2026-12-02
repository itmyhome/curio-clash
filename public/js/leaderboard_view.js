// 全服排行榜：V1.0 独立模式收拢为双核心榜（世界巡展单手最高分 + 午夜鉴宝最高连胜），冷启动 <100 人仅显 Top 20 隐藏分母
import { apiGet } from "./api.js";
import { esc } from "./i18n.js";

const ARCADE_BOARDS = new Set(["suika", "match", "rush", "breaker", "survivors", "tower", "peggle"]);

let currentBoard = "balatro_hand";

const BOARD_TABS = [
  { id: "balatro_hand", zh: "巡展单手最高分", en: "World Tour Best Hand", group: "indie" },
  { id: "blitz", zh: "鉴宝最高连胜", en: "Midnight Appraisal Streak", group: "indie" },
  { id: "suika", zh: "大西瓜榜", en: "Suika", group: "arcade" },
  { id: "match", zh: "大扫货榜", en: "Match", group: "arcade" },
  { id: "rush", zh: "奇珍突围榜", en: "Rush", group: "arcade" },
  { id: "breaker", zh: "奇珍破壁榜", en: "Breaker", group: "arcade" },
  { id: "tower", zh: "叠叠高榜", en: "Tower", group: "arcade" },
  { id: "survivors", zh: "午夜割草榜", en: "Survivors", group: "arcade" },
  { id: "peggle", zh: "弹珠台榜", en: "Peggle", group: "arcade" },
  { id: "wins", zh: "盲斗战神", en: "Duel Wins", group: "core" },
  { id: "collection", zh: "万珍图鉴", en: "Collection", group: "core" },
  { id: "streak", zh: "极限连胜", en: "Streaks", group: "core" },
  { id: "referrals", zh: "拉新大使", en: "Referrals", group: "core" },
];

export function setLeaderboardTab(boardId) {
  if (BOARD_TABS.some((b) => b.id === boardId)) {
    currentBoard = boardId;
  }
}

function rankMedal(rank) {
  if (rank === 1) return "#1";
  if (rank === 2) return "#2";
  if (rank === 3) return "#3";
  return `#${rank}`;
}

function getBeatTarget(entry, board) {
  if (board === "suika") return Number(entry.suika_best) || 0;
  if (board === "match") return Number(entry.match_best) || 0;
  if (board === "rush") return Number(entry.rush_best) || 0;
  if (board === "breaker") return Number(entry.breaker_best) || 0;
  if (board === "survivors") return Number(entry.survivors_best) || 0;
  if (board === "tower") return Number(entry.tower_best) || 0;
  if (board === "peggle") return Number(entry.peggle_best) || 0;
  return 0;
}

function metricValueHtml(entry, board, zh) {
  if (board === "balatro_hand") {
    return `<strong style="color:var(--gold)">${(entry.balatro_hand_best || 0).toLocaleString()}</strong> <span style="font-size:11px;color:var(--muted)">${zh ? `单手 · 第${entry.balatro_ante_best || 1}站` : `hand · Tour ${entry.balatro_ante_best || 1}`}</span>`;
  }
  if (board === "blitz") {
    return `<strong style="color:#c084fc">${entry.blitz_best || 0}</strong> <span style="font-size:11px;color:var(--muted)">${zh ? "连胜" : "streak"}</span>`;
  }
  if (board === "suika") {
    return `<strong style="color:var(--gold)">${(entry.suika_best || 0).toLocaleString()}</strong> <span style="font-size:11px;color:var(--muted)">${zh ? `分 · ${(entry.suika_tier || 0) + 1}阶` : `pts · T${(entry.suika_tier || 0) + 1}`}</span>`;
  }
  if (board === "match") {
    return `<strong style="color:#4ade80">${(entry.match_best || 0).toLocaleString()}</strong> <span style="font-size:11px;color:var(--muted)">${zh ? `分 · 扫${entry.match_stage || 0}关` : `pts · S${entry.match_stage || 0}`}</span>`;
  }
  if (board === "rush") {
    return `<strong style="color:#fb7185">${(entry.rush_best || 0).toLocaleString()}</strong> <span style="font-size:11px;color:var(--muted)">${zh ? `分 · 通${entry.rush_stage || 0}关` : `pts · S${entry.rush_stage || 0}`}</span>`;
  }
  if (board === "breaker") {
    return `<strong style="color:#38bdf8">${(entry.breaker_best || 0).toLocaleString()}</strong> <span style="font-size:11px;color:var(--muted)">${zh ? `分 · 第${entry.breaker_wave || 0}波` : `pts · W${entry.breaker_wave || 0}`}</span>`;
  }
  if (board === "survivors") {
    return `<strong style="color:#f97316">${(entry.survivors_best || 0).toLocaleString()}</strong> <span style="font-size:11px;color:var(--muted)">${zh ? `分` : `pts`}</span>`;
  }
  if (board === "tower") {
    return `<strong style="color:#38bdf8">${entry.tower_best || 0} ${zh ? "层" : "F"}</strong> <span style="font-size:11px;color:var(--muted)">(${(entry.tower_score || 0).toLocaleString()})</span>`;
  }
  if (board === "peggle") {
    return `<strong style="color:#c084fc">${(entry.peggle_best || 0).toLocaleString()}</strong> <span style="font-size:11px;color:var(--muted)">${zh ? `分 · 第${entry.peggle_stage || 1}关` : `pts · S${entry.peggle_stage || 1}`}</span>`;
  }
  if (board === "collection") {
    return `<strong style="color:var(--gold)">${entry.owned_count.toLocaleString()}</strong> <span style="font-size:11px;color:var(--muted)">${zh ? "件" : "cards"}</span>`;
  }
  if (board === "streak") {
    return `<strong style="color:#f59e0b">${entry.win_streak}</strong> <span style="font-size:11px;color:var(--muted)">${zh ? "连胜" : "streak"}</span>`;
  }
  if (board === "referrals") {
    return `<strong style="color:var(--green)">${entry.ref_count}</strong> <span style="font-size:11px;color:var(--muted)">${zh ? "位新友" : "friends"}</span>`;
  }
  return `<strong style="color:var(--gold)">${entry.total_wins} ${zh ? "胜" : "W"}</strong> <span style="font-size:11px;color:var(--muted)">(${entry.win_rate}%)</span>`;
}

export async function renderLeaderboardView(root, ctx) {
  const zh = ctx.lang === "zh";
  const features = ctx.profile?.features || {};
  const allowedList = Array.isArray(features.boards) && features.boards.length
    ? features.boards
    : BOARD_TABS.map((b) => b.id);
  const allowedSet = new Set(allowedList);
  const visibleTabs = BOARD_TABS.filter((b) => allowedSet.has(b.id));

  if (ctx.preferredLeaderboardBoard && allowedSet.has(ctx.preferredLeaderboardBoard)) {
    currentBoard = ctx.preferredLeaderboardBoard;
    ctx.preferredLeaderboardBoard = "";
  }
  if (!allowedSet.has(currentBoard)) {
    currentBoard = visibleTabs[0]?.id || "balatro_hand";
  }

  root.innerHTML = `<div class="panel">${zh ? "正在加载全服排行榜…" : "Loading Global Rankings…"}</div>`;

  const res = await apiGet(`/api/v1/leaderboard?board=${encodeURIComponent(currentBoard)}`);
  if (!res.ok) {
    root.innerHTML = `<div class="panel">${esc(res.data.error || "Failed to load leaderboard")}</div>`;
    return;
  }

  const { season, me, entries, hide_population: hidePopulation, max_rows: maxRows } = res.data;
  const boardMeta = visibleTabs.find((b) => b.id === currentBoard) || visibleTabs[0] || BOARD_TABS[0];
  const isArcadeBoard = ARCADE_BOARDS.has(currentBoard);
  const isIndie = Boolean(features.is_indie_v1);
  const oopbuyOn = Boolean(features.oopbuy_enabled);

  const myRankBanner = me ? (() => {
    const rankLine = hidePopulation || me.total_players == null
      ? (zh ? `当前本榜排名 <strong style="color:var(--gold)">#${me.rank}</strong>` : `Current Rank <strong style="color:var(--gold)">#${me.rank}</strong>`)
      : (zh ? `当前本榜全服第 <strong style="color:var(--gold)">#${me.rank}</strong> / ${me.total_players} 名` : `Global Rank <strong style="color:var(--gold)">#${me.rank}</strong> / ${me.total_players}`);
    const myBestSummary = zh
      ? `本榜我的最佳：${metricValueHtml(me, currentBoard, true)}`
      : `My Best: ${metricValueHtml(me, currentBoard, false)}`;
    const primaryCta = currentBoard === "balatro_hand"
      ? `<button class="btn sm" id="btnLbPlayPrimary">${zh ? "开启世界巡展冲榜" : "Play World Tour"}</button>`
      : currentBoard === "blitz"
        ? `<button class="btn sm" id="btnLbPlayPrimary">${zh ? "开启 10 秒鉴宝冲榜" : "Play Midnight Appraisal"}</button>`
        : isArcadeBoard
          ? `<button class="btn sm" id="btnLbGoArcade">${zh ? `去打「${boardMeta.zh}」` : `Play ${boardMeta.en}`}</button>`
          : `<button class="btn sm" id="btnLbGoDuel">${zh ? "去盲斗冲榜" : "Duel to Climb"}</button>`;

    return `
      <div class="panel" style="border-color:rgba(201,162,75,.42)">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <strong style="font-size:16px;color:var(--gold)">${esc(me.display_name)}</strong>
              <span class="badge tier-UR">${esc(season.code)} · ${zh ? `距结算 ${season.days_left} 天` : `${season.days_left}d left`}</span>
              ${oopbuyOn && me.oopbuy_bound ? `<span class="badge" style="color:var(--green)">Oopbuy</span>` : ""}
            </div>
            <div style="font-size:12px;color:var(--muted);margin-top:4px">
              ${rankLine} · ${myBestSummary}
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${primaryCta}
            ${!isIndie && oopbuyOn ? `<button class="btn sec sm" id="btnLbCopyRef">${zh ? "邀请好友" : "Invite Friends"}</button>` : ""}
          </div>
        </div>
      </div>`;
  })() : "";

  root.innerHTML = `
    ${myRankBanner}

    <div class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px">
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${visibleTabs.map((tb) => `
            <button class="chip-btn ${currentBoard === tb.id ? "active" : ""}" data-board="${tb.id}">
              ${zh ? tb.zh : tb.en}
            </button>`).join("")}
        </div>
        <span style="font-size:11px;color:var(--muted)">
          ${zh ? `Top ${maxRows || 20} · 0% 氪金数值公平榜` : `Top ${maxRows || 20} · 0% Pay-to-Win Fair Play`}
        </span>
      </div>

      ${entries.length ? `
        <div class="lb-list">
          ${entries.map((e) => {
            const beatVal = getBeatTarget(e, currentBoard);
            return `
            <div class="lb-row ${e.rank <= 3 ? `top-${e.rank}` : ""} ${e.is_me ? "is-me" : ""}">
              <div class="lb-rank">${rankMedal(e.rank)}</div>
              <div class="lb-player">
                ${e.avatar
                  ? `<img src="${esc(e.avatar)}" alt="" class="lb-avatar" />`
                  : `<div class="lb-avatar-fallback" style="font-size:12px;font-weight:900;color:var(--gold)">${esc((e.display_name || "#").slice(0, 2))}</div>`}
                <div style="min-width:0">
                  <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
                    <strong style="font-size:13px">${esc(e.display_name)}</strong>
                    ${e.is_me ? `<span class="badge" style="background:var(--gold);color:#111;font-size:10px;font-weight:900">${zh ? "我" : "YOU"}</span>` : ""}
                    ${oopbuyOn && e.oopbuy_bound ? `<span class="badge" style="color:var(--green);font-size:10px">Oopbuy</span>` : ""}
                  </div>
                  <div style="font-size:11px;color:var(--muted);margin-top:2px">
                    ${isIndie
                      ? (zh ? `已收录 ${e.owned_count} 件真实馆藏` : `${e.owned_count} real artifacts collected`)
                      : (zh ? `图鉴 ${e.owned_count} · 胜 ${e.total_wins}/${e.total_duels}` : `${e.owned_count} cards · ${e.total_wins}/${e.total_duels} W`)}
                  </div>
                </div>
              </div>
              <div class="lb-metric" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end">
                <div>${metricValueHtml(e, currentBoard, zh)}</div>
                ${isArcadeBoard && beatVal > 0 && !e.is_me
                  ? `<button class="chip-btn lb-beat-btn" data-lb-beat="${beatVal}" data-lb-from="${esc(e.display_name)}">${zh ? "踢馆" : "Beat"}</button>`
                  : ""}
              </div>
            </div>`;
          }).join("")}
        </div>
      ` : `
        <div style="text-align:center;padding:30px;color:var(--muted)">
          <div style="margin-bottom:12px">${zh ? `「${boardMeta.zh}」虚位以待，成为本榜第一位全服冠军吧！` : `No entries on ${boardMeta.en} yet — claim the #1 spot!`}</div>
          <button class="btn sm" id="btnLbEmptyPlay">${zh ? "立即开打抢占第 1 名" : "Play Now & Claim #1"}</button>
        </div>`}
    </div>`;

  root.querySelectorAll("[data-board]").forEach((btn) => {
    btn.onclick = () => {
      currentBoard = btn.dataset.board;
      renderLeaderboardView(root, ctx);
    };
  });
  root.querySelectorAll("[data-lb-beat]").forEach((btn) => {
    btn.onclick = () => {
      const beat = Number(btn.dataset.lbBeat) || 0;
      const from = btn.dataset.lbFrom || "";
      ctx.openArcade(currentBoard, { beat, from });
    };
  });
  const goPrimary = root.querySelector("#btnLbPlayPrimary") || root.querySelector("#btnLbEmptyPlay");
  if (goPrimary) {
    goPrimary.onclick = () => {
      if (currentBoard === "balatro_hand") ctx.navigate("balatro");
      else if (currentBoard === "blitz") ctx.navigate("blitz");
      else if (isArcadeBoard) ctx.openArcade(currentBoard);
      else ctx.navigate("duel");
    };
  }
  const goArcade = root.querySelector("#btnLbGoArcade");
  if (goArcade) goArcade.onclick = () => ctx.openArcade(currentBoard);
  const goDuel = root.querySelector("#btnLbGoDuel");
  if (goDuel) goDuel.onclick = () => ctx.navigate("duel");
  const cpRef = root.querySelector("#btnLbCopyRef");
  if (cpRef) cpRef.onclick = async () => {
    const link = `${location.origin}/?ref=${ctx.profile.ref_code}`;
    try { await navigator.clipboard.writeText(link); } catch {}
    ctx.toast(zh ? `邀请链接已复制：${link}` : `Invite link copied: ${link}`);
  };
}
