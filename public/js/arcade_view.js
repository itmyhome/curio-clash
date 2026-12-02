// V3.1 🕹️ 《奇珍游乐场（Curio Arcade）》统一入口外壳 + 全游戏断点续玩 + 全服榜直达 + 高清战报海报 + 踢馆挑战靶心条
// 一键畅玩 5 大 60fps HTML5 街机大作：🍉 合成大西瓜 / 🧱 奇珍破壁 / ⚔️ 博物馆午夜割草 / 📦 古董叠叠高 / 🎱 大都会物理弹珠台
import { apiPost } from "./api.js";
import { hasArcadeCheckpoint } from "./arcade_save.js";
import { openArcadePosterModal } from "./arcade_share.js";
import { mountBreakerGame } from "./breaker_game.js";
import { isSfxEnabled, playFeverFanfare, playJackpot, toggleSfx } from "./duel_sfx.js";
import { esc } from "./i18n.js";
import { mountMatchGame } from "./match_game.js";
import { mountRushGame } from "./rush_game.js";
import { mountSuikaGame } from "./suika_game.js";
import { mountSurvivorsGame } from "./survivors_game.js";
import { mountTowerGame } from "./tower_game.js";
import { renderPeggleView } from "./peggle_view.js";

export const ARCADE_GAMES = [
  { id: "suika", icon: "🍉", zh: "合成大西瓜", en: "Curio Suika", sub_zh: "物理滚球11阶连爆", sub_en: "11-Tier Merge" },
  { id: "match", icon: "🧺", zh: "奇珍大扫货", en: "Curio Match", sub_zh: "开心找不停·文物三消", sub_en: "Triple Match" },
  { id: "rush", icon: "🔫", zh: "奇珍突围", en: "Curio Rush", sub_zh: "向末日开炮·倍增门", sub_en: "Gate Shooter" },
  { id: "breaker", icon: "🧱", zh: "奇珍破壁", en: "Curio Breaker", sub_zh: "拉弓连弹·肉鸽破砖", sub_en: "Brick Roguelike" },
  { id: "tower", icon: "📦", zh: "古董叠叠高", en: "Curio Tower", sub_zh: "摆锤精准盖楼冲顶", sub_en: "Skyscraper Drop" },
  { id: "survivors", icon: "⚔️", zh: "午夜割草", en: "Survivors", sub_zh: "走位躲怪·清屏割草", sub_en: "Action Horde" },
  { id: "peggle", icon: "🎱", zh: "物理弹珠台", en: "Curio Peggle", sub_zh: "8大机关关+无尽", sub_en: "8 Stages + Endless" },
];

const GAME_ALIASES = {
  suika: "suika",
  watermelon: "suika",
  merge: "suika",
  match: "match",
  goods: "match",
  shelf: "match",
  tile: "match",
  sheep: "match",
  triple: "match",
  find: "match",
  rush: "rush",
  gate: "rush",
  gates: "rush",
  shooter: "rush",
  doomsday: "rush",
  lastwar: "rush",
  breaker: "breaker",
  bricks: "breaker",
  brick: "breaker",
  punball: "breaker",
  ball: "breaker",
  survivors: "survivors",
  survivor: "survivors",
  grass: "survivors",
  vampire: "survivors",
  tower: "tower",
  stack: "tower",
  peggle: "peggle",
  pinball: "peggle",
};

const VALID_SUBGAMES = ARCADE_GAMES.map((g) => g.id);
const SUBGAME_STORAGE_KEY = "cc_arc_subgame";

export function normalizeArcadeGame(raw) {
  const key = String(raw || "").trim().toLowerCase();
  return GAME_ALIASES[key] || "";
}

function loadSavedSubGame() {
  try {
    const v = sessionStorage.getItem(SUBGAME_STORAGE_KEY);
    if (v && VALID_SUBGAMES.includes(v)) return v;
  } catch {}
  return "suika";
}

function persistSubGame(id) {
  try {
    sessionStorage.setItem(SUBGAME_STORAGE_KEY, id);
  } catch {}
}

const arcadeState = {
  subGame: loadSavedSubGame(), // "suika" | "match" | "rush" | "breaker" | "survivors" | "tower" | "peggle"
  stats: null,
  pendingOpts: null, // 直达某游戏时的附加参数（如弹珠台 stage / power）
  challenge: null, // { game, beat, from, beaten }
  consumeChallengeTrial: false, // 好友踢馆短链首次体验未解锁游戏的 1 局免锁标记
  liveSnapshots: {}, // { [gameId]: { value, subLine, highlightTag, artifact } }
};

let activeScoreListener = null;
let activeXpListener = null;

// 游戏玩法卖点文案（供未解锁预览卡展示）
const GAME_PITCH = {
  suika: { zh: "11 阶大都会真实文物物理滚球合成，冲刺镇馆大西瓜 UR！", en: "11-tier Met Museum physics merge chain to Grand UR!" },
  match: { zh: "真实高清馆藏多层堆叠三消，7 格鎏金展托 + 移出救场！", en: "Multi-layer Met artifact triple-match with 7-slot tray!" },
  rush: { zh: "2.5D 倍增门算术射击跑酷！集火把红门 -5 打翻成蓝门 ×2，冲破巨像 Boss！", en: "2.5D arithmetic gate shooter — flip red gates blue & smash Bosses!" },
  breaker: { zh: "拉弓瞄准 2 次折射预判！几十颗弹球钻缝连弹清屏 + 7 大肉鸽进化！", en: "Aim 2-bounce bank shots + 7 roguelike ball evolutions!" },
  tower: { zh: "单指精准摆锤盖楼冲顶，连续完美居中解锁黄金加倍！", en: "Precision pendulum stacking — build a museum skyscraper!" },
  survivors: { zh: "3 大主题展厅 + 无尽噩梦！升级 6 大文物神器走位割草斩杀法老王！", en: "3 museum halls + 6 relic weapons + Boss action horde!" },
  peggle: { zh: "8 大物理机关关 + 无尽大师赛 + 传送门与黑洞引力，清光橙钉触发彩虹狂热！", en: "8 physics puzzle stages + portals, gravity wells & Rainbow Fever!" },
};

function getPassInfo(profile) {
  const p = profile?.arcade_pass;
  if (p && Array.isArray(p.games)) return p;
  return {
    xp: 0,
    level: 1,
    max_level: 6,
    early_unlock_cost: 120,
    unlocked_count: 2,
    total_count: ARCADE_GAMES.length,
    all_unlocked: false,
    next_unlock: { id: "rush", lv: 2, req_xp: 60, xp_needed: 60, icon: "🔫", zh: "奇珍突围", en: "Curio Rush" },
    progress_pct: 0,
    unlocked_games: ["suika", "match"],
    games: ARCADE_GAMES.map((g, idx) => ({
      id: g.id,
      lv: idx < 2 ? 1 : idx,
      req_xp: idx < 2 ? 0 : [0, 0, 60, 150, 280, 440, 640][idx] || 640,
      icon: g.icon,
      zh: g.zh,
      en: g.en,
      unlocked: idx < 2,
      xp_needed: idx < 2 ? 0 : [0, 0, 60, 150, 280, 440, 640][idx] || 640,
      early_unlock_cost: 120,
      trial_available: idx >= 2,
    })),
  };
}

/**
 * 设置要直达的游乐场子游戏（支持 URL 深度链接、站内直通车、排行榜踢馆或外部 Bridge 调用）
 */
export function setArcadeTarget(gameId, opts = null) {
  const norm = normalizeArcadeGame(gameId);
  if (norm) {
    arcadeState.subGame = norm;
    persistSubGame(norm);
  }
  if (opts && typeof opts === "object" && Number(opts.beat) > 0) {
    arcadeState.challenge = {
      game: norm || arcadeState.subGame,
      beat: Math.floor(Number(opts.beat)),
      from: String(opts.from || "").trim().slice(0, 28),
      beaten: false,
    };
  }
  arcadeState.pendingOpts = opts && typeof opts === "object" ? opts : null;
  return arcadeState.subGame;
}

export function getActiveArcadeGame() {
  return arcadeState.subGame;
}

function syncArcadeUrl(gameId) {
  try {
    const nextUrl = `/?tab=arcade&game=${encodeURIComponent(gameId)}`;
    if (`${location.pathname}${location.search}` !== nextUrl) {
      history.replaceState({}, "", nextUrl);
    }
  } catch {}
}

function getFallbackBestSnapshot(gameId, profile, zh) {
  const arc = profile?.entitlements?.arcade || {};
  const pg = profile?.peggle || {};
  if (gameId === "suika") {
    const sc = Number(arc.best_suika || 0);
    const tier = Number(arc.best_suika_tier || 0) + 1;
    return {
      value: sc,
      subLine: zh ? `历史最高合成：${tier} 阶文物` : `Best Synthesis: Tier ${tier}`,
      highlightTag: tier >= 11 ? (zh ? "👑 11 阶镇馆大西瓜 UR 达成！" : "👑 GRAND T11 UR ACHIEVED!") : "",
      artifact: null,
    };
  }
  if (gameId === "tower") {
    const fl = Number(arc.best_tower || 0);
    const sc = Number(arc.best_tower_score || 0);
    return {
      value: fl,
      subLine: zh ? `历史最高盖楼得分：${sc.toLocaleString()} 分` : `Best Tower Score: ${sc.toLocaleString()} pts`,
      highlightTag: fl >= 22 ? (zh ? "👑 22 层冲顶大师认证！" : "👑 22F SKYMASTER!") : "",
      artifact: null,
    };
  }
  if (gameId === "survivors") {
    const sc = Number(arc.best_survivors || 0);
    const kills = Number(arc.survivors_boss_kills || 0);
    return {
      value: sc,
      subLine: zh ? `历史斩杀黄金法老王 Boss：${kills} 次` : `Pharaoh Boss Defeats: ${kills}`,
      highlightTag: kills > 0 ? (zh ? "👑 黄金法老王屠龙者！" : "👑 PHARAOH SLAYER!") : "",
      artifact: null,
    };
  }
  if (gameId === "breaker") {
    const sc = Number(arc.best_breaker || 0);
    const wv = Number(arc.best_breaker_wave || 0);
    return {
      value: sc,
      subLine: zh ? `历史最高突破：第 ${wv} 波` : `Highest Wave Reached: Wave ${wv}`,
      highlightTag: wv >= 10 ? (zh ? "👑 第 10 波破壁大师！" : "👑 WAVE 10 BREAKER MASTER!") : "",
      artifact: null,
    };
  }
  if (gameId === "rush") {
    const sc = Number(arc.best_rush || 0);
    const stg = Number(arc.best_rush_stage || 0);
    return {
      value: sc,
      subLine: zh ? `历史最高击破：${stg} 座关底巨像 Boss` : `Highest Bosses Cleared: ${stg}`,
      highlightTag: stg >= 3 ? (zh ? "👑 连破 3 关末日突围大师！" : "👑 3-STAGE RUSH MASTER!") : "",
      artifact: null,
    };
  }
  if (gameId === "match") {
    const sc = Number(arc.best_match || 0);
    const stg = Number(arc.best_match_stage || 0);
    return {
      value: sc,
      subLine: zh ? `历史最高扫清：${stg} 关珍宝库` : `Highest Vaults Cleared: ${stg}`,
      highlightTag: stg >= 3 ? (zh ? "👑 连扫 3 关大扫货大师！" : "👑 3-STAGE MATCH MASTER!") : "",
      artifact: null,
    };
  }
  const pgSc = Number(pg.best_score || 0);
  const pgSt = Number(pg.best_stage || 1);
  return {
    value: pgSc,
    subLine: zh ? `历史最高通关：第 ${pgSt} 关` : `Highest Stage Cleared: Stage ${pgSt}`,
    highlightTag: pgSt >= 8 ? (zh ? "🌌 无尽大师赛解锁！" : "🌌 ENDLESS MASTER!") : "",
    artifact: null,
  };
}

export async function renderArcadeView(root, ctx) {
  const zh = ctx.lang === "zh";
  const uid = ctx.profile?.id || "";
  const arc = ctx.profile?.entitlements?.arcade || {};
  const tabs = ARCADE_GAMES;

  if (activeScoreListener) {
    window.removeEventListener("cc-arcade-score", activeScoreListener);
    activeScoreListener = null;
  }
  if (activeXpListener) {
    window.removeEventListener("cc-arcade-xp", activeXpListener);
    activeXpListener = null;
  }

  // 同步当前游戏到地址栏，收藏或刷新页面均可直达本游戏
  syncArcadeUrl(arcadeState.subGame);

  const renderPassStripHtml = (pass) => {
    const nextU = pass.next_unlock;
    return `
      <div class="arc-pass-strip" id="arcPassStrip">
        <div class="arc-pass-left">
          <span class="badge" style="background:rgba(245,197,66,.22);color:#fde047;font-weight:900">
            🎟️ ${zh ? `游乐场通行证 Lv.${pass.level}` : `Arcade Pass Lv.${pass.level}`}
          </span>
          <span style="font-size:12px;color:#cbd5e1;font-weight:700">
            ${nextU
              ? (zh
                  ? `⭐ ${pass.xp} / ${nextU.req_xp} XP · 下一解锁：<strong style="color:#fde047">${nextU.icon} ${nextU.zh}</strong>（还差 ${nextU.xp_needed} XP）`
                  : `⭐ ${pass.xp} / ${nextU.req_xp} XP · Next: <strong style="color:#fde047">${nextU.icon} ${nextU.en}</strong> (${nextU.xp_needed} XP left)`)
              : (zh
                  ? `👑 累计 ${pass.xp} XP · 7 款游乐场大作已全部解锁！`
                  : `👑 ${pass.xp} XP · All 7 Arcade Games Unlocked!`)}
          </span>
        </div>
        <div class="arc-pass-bar-wrap">
          <div class="progress-bar" style="height:6px;margin:0;background:rgba(8,12,24,.8)">
            <div class="progress-fill" style="width:${pass.progress_pct}%;background:linear-gradient(90deg,#38bdf8,#f5c542,#4ade80)"></div>
          </div>
          <span style="font-size:11px;color:#86efac;font-weight:800;white-space:nowrap">${pass.unlocked_count}/${pass.total_count} ${zh ? "已解锁" : "Unlocked"}</span>
        </div>
      </div>`;
  };

  const renderTabGridHtml = (pass) => {
    const map = new Map((pass.games || []).map((g) => [g.id, g]));
    return tabs
      .map((t) => {
        const info = map.get(t.id);
        const unlocked = info ? Boolean(info.unlocked) : true;
        const hasCp = unlocked && hasArcadeCheckpoint(uid, t.id);
        return `
          <button class="arc-game-tab ${arcadeState.subGame === t.id ? "active" : ""} ${unlocked ? "" : "locked"}" data-arc-tab="${t.id}">
            <span style="font-size:21px;${unlocked ? "" : "filter:grayscale(0.65);opacity:0.85"}">${t.icon}</span>
            <div style="text-align:left;min-width:0">
              <div class="arc-tab-title">
                <span>${zh ? t.zh : t.en}</span>
                ${hasCp ? `<span class="arc-resume-pill">⏸ ${zh ? "续玩" : "Saved"}</span>` : ""}
                ${!unlocked ? `<span class="arc-lock-pill">🔒 Lv.${info.lv}</span>` : ""}
              </div>
              <div class="arc-tab-sub">${unlocked ? (zh ? t.sub_zh : t.sub_en) : (zh ? `差 ${info.xp_needed} XP 或 ${info.early_unlock_cost} 金粉` : `${info.xp_needed} XP or ${info.early_unlock_cost} Dust`)}</div>
            </div>
          </button>`;
      })
      .join("");
  };

  const pass = getPassInfo(ctx.profile);

  root.innerHTML = `
    <div class="arc-switcher-bar">
      <div class="arc-tab-grid" id="arcTabGrid">${renderTabGridHtml(pass)}</div>
      <div class="arc-toolbar-actions">
        <span class="badge" style="background:rgba(245,197,66,.16);color:var(--gold)">
          ✨ ${arc.daily_dust || 0}/150
        </span>
        <button class="chip-btn" id="btnArcLeaderboard" title="${zh ? "查看本游戏全服排行榜并向高手踢馆" : "Open Global Leaderboard"}">🏆 ${zh ? "榜单" : "Rank"}</button>
        <button class="chip-btn" id="btnArcFlexPoster" title="${zh ? "生成高清 PNG 战报海报 & 复制「破我纪录」踢馆链接" : "Flex Poster & Challenge Link"}">📸 ${zh ? "晒分" : "Flex"}</button>
        <button class="chip-btn" id="btnArcSfx" title="${zh ? "开关游戏音效" : "Toggle Sound"}">${isSfxEnabled() ? "🔊" : "🔇"}</button>
      </div>
    </div>
    <div id="arcPassHost">${renderPassStripHtml(pass)}</div>
    <div id="arcChallengeHost"></div>
    <div id="arcadeStageMount"></div>
  `;

  const bindTabClicks = () => {
    root.querySelectorAll("[data-arc-tab]").forEach((btn) => {
      btn.onclick = () => {
        const next = btn.dataset.arcTab;
        if (next === arcadeState.subGame) return;
        // 切换子游戏前同步刷盘当前对局进度，保证返回即可 100% 续玩
        window.dispatchEvent(new Event("cc-arcade-flush"));
        arcadeState.subGame = next;
        arcadeState.pendingOpts = null;
        persistSubGame(next);
        renderArcadeView(root, ctx);
      };
    });
  };
  bindTabClicks();

  // 实时监听所有 7 款游戏完赛发放的通行证经验值（XP），刷新顶部进度条并在解锁新游戏时弹出欢呼弹窗！
  activeXpListener = (ev) => {
    if (!document.body.contains(root)) {
      window.removeEventListener("cc-arcade-xp", activeXpListener);
      return;
    }
    const award = ev?.detail;
    if (!award) return;
    const latestPass = award.pass || getPassInfo(ctx.profile);
    const passHost = root.querySelector("#arcPassHost");
    const tabGrid = root.querySelector("#arcTabGrid");
    if (passHost) passHost.innerHTML = renderPassStripHtml(latestPass);
    if (tabGrid) {
      tabGrid.innerHTML = renderTabGridHtml(latestPass);
      bindTabClicks();
    }

    if (Array.isArray(award.newly_unlocked) && award.newly_unlocked.length > 0) {
      playJackpot(true);
      const firstNew = award.newly_unlocked[0];
      ctx.openModal(
        `
        <div style="text-align:center">
          <div style="font-size:48px;line-height:1;margin-bottom:8px">🎉</div>
          <div class="badge" style="background:rgba(245,197,66,.22);color:#fde047;margin-bottom:8px">
            🎟️ ${zh ? `通行证晋升 Lv.${award.new_level} · +${award.xp_gained} XP` : `Pass Lv.${award.new_level} · +${award.xp_gained} XP`}
          </div>
          <h3 style="margin:4px 0 10px;color:#fff;font-size:20px">${zh ? "恭喜解锁全新游乐场大作！" : "New Arcade Game Unlocked!"}</h3>
          <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px">
            ${award.newly_unlocked
              .map(
                (g) => `
              <div style="display:flex;align-items:center;gap:12px;background:#0e172c;border:1px solid rgba(245,197,66,.5);border-radius:12px;padding:10px 12px;text-align:left">
                <span style="font-size:32px">${g.icon}</span>
                <div>
                  <div style="font-size:15px;font-weight:900;color:#fde047">${zh ? g.zh : g.en}</div>
                  <div style="font-size:12px;color:#cbd5e1;margin-top:2px">${zh ? GAME_PITCH[g.id]?.zh || "" : GAME_PITCH[g.id]?.en || ""}</div>
                </div>
              </div>`
              )
              .join("")}
          </div>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn sec sm" id="btnArcUnlockLater" style="flex:1">${zh ? "稍后再玩" : "Later"}</button>
            <button type="button" class="btn sm" id="btnArcUnlockPlayNow" style="flex:1">🕹️ ${zh ? `立即试玩《${firstNew.zh}》→` : `Play ${firstNew.en} →`}</button>
          </div>
        </div>`,
        (box) => {
          box.querySelector("#btnArcUnlockLater").onclick = () => ctx.closeModal();
          box.querySelector("#btnArcUnlockPlayNow").onclick = () => {
            ctx.closeModal();
            window.dispatchEvent(new Event("cc-arcade-flush"));
            arcadeState.subGame = firstNew.id;
            persistSubGame(firstNew.id);
            renderArcadeView(root, ctx);
          };
        }
      );
    } else if (award.xp_gained > 0) {
      ctx.toast(
        zh
          ? `⭐ 游乐场通行证 +${award.xp_gained} XP！（当前 ${latestPass.xp} XP）`
          : `⭐ Arcade Pass +${award.xp_gained} XP! (${latestPass.xp} XP)`
      );
    }
  };
  window.addEventListener("cc-arcade-xp", activeXpListener);

  const challengeHost = root.querySelector("#arcChallengeHost");

  const openCurrentPoster = () => {
    const gid = arcadeState.subGame;
    const live = arcadeState.liveSnapshots[gid];
    const fallback = getFallbackBestSnapshot(gid, ctx.profile, zh);
    const useLive = live && Number(live.value) > 0 && Number(live.value) >= Number(fallback.value) * 0.5;
    const snap = useLive ? live : (Number(fallback.value) > 0 ? fallback : (live || fallback));
    openArcadePosterModal(ctx, {
      gameId: gid,
      primaryValue: snap.value || 0,
      subLine: snap.subLine || "",
      highlightTag: snap.highlightTag || "",
      artifact: snap.artifact || null,
    });
  };

  const renderChallengeBar = (curVal = 0) => {
    if (!challengeHost) return;
    const ch = arcadeState.challenge;
    if (!ch || ch.game !== arcadeState.subGame || !ch.beat) {
      challengeHost.innerHTML = "";
      return;
    }
    const unit = ch.game === "tower" ? (zh ? "层" : "F") : (zh ? "分" : "PTS");
    if (curVal === 0 && ch.beaten) ch.beaten = false; // 重开新局时同步重置踢馆靶心状态
    const pct = Math.min(100, Math.round((curVal / Math.max(1, ch.beat)) * 100));
    const justBeat = !ch.beaten && curVal > ch.beat;
    if (justBeat) {
      ch.beaten = true;
      playFeverFanfare();
      ctx.toast(
        zh
          ? `🏆 踢馆大捷！你已反超 ${ch.from || "馆长"} 的 ${ch.beat.toLocaleString()} ${unit}纪录！快点击「晒分」反手晒回去！`
          : `🏆 RECORD BEATEN! You passed ${ch.from || "Curator"}'s ${ch.beat.toLocaleString()} ${unit}!`
      );
    }

    const remain = Math.max(1, ch.beat - curVal + 1);
    challengeHost.innerHTML = `
      <div class="arc-challenge-bar ${ch.beaten ? "beaten" : ""}">
        <div style="flex:1;min-width:0">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12.5px;font-weight:900">
            <span>${ch.beaten ? "🏆" : "🎯"}</span>
            <span style="color:${ch.beaten ? "#86efac" : "#fde047"}">
              ${ch.beaten
                ? (zh
                    ? `踢馆成功！你已超越 ${esc(ch.from || "馆长")} 的 ${ch.beat.toLocaleString()} ${unit}纪录！`
                    : `CHALLENGE BEATEN! You passed ${esc(ch.from || "Curator")}'s ${ch.beat.toLocaleString()} ${unit}!`)
                : (zh
                    ? `踢馆目标：超越 ${esc(ch.from || "神秘馆长")} 的 ${ch.beat.toLocaleString()} ${unit}（当前 ${curVal.toLocaleString()} · 还差 ${remain.toLocaleString()}）`
                    : `Target: Beat ${esc(ch.from || "Curator")}'s ${ch.beat.toLocaleString()} ${unit} (Now ${curVal.toLocaleString()})`)}
            </span>
          </div>
          <div class="progress-bar" style="height:5px;margin:5px 0 0;background:rgba(8,12,24,.7)">
            <div class="progress-fill" style="width:${ch.beaten ? 100 : pct}%;background:${ch.beaten ? "linear-gradient(90deg,#22c55e,#86efac)" : "linear-gradient(90deg,#f59e0b,#fde047)"}"></div>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0">
          ${ch.beaten ? `<button class="btn sm" id="btnArcBeatFlex" style="padding:5px 10px">📸 ${zh ? "反手晒战报" : "Flex Back"}</button>` : ""}
          <button class="chip-btn" id="btnArcBeatClose" style="font-size:11px;padding:3px 8px">✕</button>
        </div>
      </div>`;

    challengeHost.querySelector("#btnArcBeatClose").onclick = () => {
      arcadeState.challenge = null;
      challengeHost.innerHTML = "";
    };
    const bf = challengeHost.querySelector("#btnArcBeatFlex");
    if (bf) bf.onclick = openCurrentPoster;
  };

  // 实时监听 4 款游戏上报的当前分数，驱动踢馆靶心条与“实时晒当前分”
  activeScoreListener = (ev) => {
    if (!document.body.contains(root)) {
      window.removeEventListener("cc-arcade-score", activeScoreListener);
      return;
    }
    const d = ev?.detail;
    if (!d || !d.game) return;
    arcadeState.liveSnapshots[d.game] = d;
    if (d.game === arcadeState.subGame) {
      renderChallengeBar(Number(d.value) || 0);
    }
  };
  window.addEventListener("cc-arcade-score", activeScoreListener);
  renderChallengeBar(Number(arcadeState.liveSnapshots[arcadeState.subGame]?.value) || 0);

  root.querySelector("#btnArcLeaderboard").onclick = () => {
    window.dispatchEvent(new Event("cc-arcade-flush"));
    ctx.openLeaderboard(arcadeState.subGame);
  };
  root.querySelector("#btnArcFlexPoster").onclick = openCurrentPoster;
  root.querySelector("#btnArcSfx").onclick = () => {
    toggleSfx();
    const b = root.querySelector("#btnArcSfx");
    if (b) b.textContent = isSfxEnabled() ? "🔊" : "🔇";
  };

  const pendingOpts = arcadeState.pendingOpts;
  arcadeState.pendingOpts = null;

  const mount = root.querySelector("#arcadeStageMount");

  // 校验当前游戏是否已解锁（支持好友踢馆短链赠送 1 局免锁体验，否则渲染锁态预览与 120 金粉提前解锁卡）
  const activeEntry = (pass.games || []).find((g) => g.id === arcadeState.subGame);
  const canUseChallengeTrial = Boolean(
    activeEntry &&
      !activeEntry.unlocked &&
      activeEntry.trial_available &&
      arcadeState.challenge &&
      arcadeState.challenge.game === arcadeState.subGame &&
      arcadeState.challenge.beat > 0
  );

  if (activeEntry && !activeEntry.unlocked && !canUseChallengeTrial) {
    const dust = Number(ctx.profile?.dust) || 0;
    const cost = Number(activeEntry.early_unlock_cost) || 120;
    const canAfford = dust >= cost;
    const pct = Math.max(0, Math.min(100, Math.round((pass.xp / Math.max(1, activeEntry.req_xp)) * 100)));
    const pitch = GAME_PITCH[activeEntry.id] || { zh: "", en: "" };
    const starterGame = pass.games.find((g) => g.unlocked) || { id: "suika", zh: "合成大西瓜", en: "Curio Suika" };

    mount.innerHTML = `
      <div class="arc-locked-card panel">
        <div style="font-size:56px;line-height:1;margin-bottom:8px">${activeEntry.icon}</div>
        <div class="badge" style="background:rgba(245,197,66,.2);color:#fde047;margin-bottom:8px">
          🔒 ${zh ? `通行证 Lv.${activeEntry.lv} 免费解锁（需要 ${activeEntry.req_xp} XP）` : `Unlocks Free at Pass Lv.${activeEntry.lv} (${activeEntry.req_xp} XP)`}
        </div>
        <h2 style="margin:4px 0 8px;color:#fff;font-size:22px">${zh ? activeEntry.zh : activeEntry.en}</h2>
        <p style="margin:0 auto 14px;max-width:460px;font-size:13.5px;color:#cbd5e1;line-height:1.6">${zh ? pitch.zh : pitch.en}</p>

        <div style="max-width:400px;margin:0 auto 16px;background:#0b1222;border:1px solid #243352;border-radius:12px;padding:10px 14px">
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px">
            <span style="color:#94a3b8">${zh ? "当前通行证经验" : "Current Pass XP"}</span>
            <strong style="color:#fde047">${pass.xp} / ${activeEntry.req_xp} XP（${zh ? `还差 ${activeEntry.xp_needed} XP` : `${activeEntry.xp_needed} left`}）</strong>
          </div>
          <div class="progress-bar" style="height:8px;margin:0">
            <div class="progress-fill" style="width:${pct}%;background:linear-gradient(90deg,#38bdf8,#f5c542)"></div>
          </div>
          <div style="font-size:11px;color:#86efac;margin-top:6px">
            💡 ${zh ? "完成任意已解锁游乐场对局即可赚取 30~120 XP（约 1~2 局即可升一级！）" : "Finish runs in unlocked games to earn 30–120 XP each!"}
          </div>
        </div>

        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;max-width:440px;margin:0 auto 18px">
          <button type="button" class="btn" id="btnArcGoEarnXp" style="flex:1;min-width:170px">
            🎮 ${zh ? `去玩《${starterGame.zh}》赚经验` : `Play ${starterGame.en} for XP`}
          </button>
          <button type="button" class="btn blue" id="btnArcDustUnlock" style="flex:1;min-width:170px" ${canAfford ? "" : "disabled"}>
            ✨ ${zh ? `花 ${cost} 金粉立即解锁` : `Unlock Now (${cost} Dust)`}
          </button>
        </div>
        ${!canAfford ? `<div style="font-size:11.5px;color:#94a3b8;margin-top:-10px;margin-bottom:14px">${zh ? `当前金粉 ${dust}，还差 ${cost - dust} 金粉可提前解锁` : `You have ${dust} Dust (${cost - dust} more needed)`}</div>` : ""}

        <div class="arc-roadmap-box">
          <div style="font-size:11.5px;font-weight:800;color:#94a3b8;margin-bottom:8px">🗺️ ${zh ? "游乐场 7 大作解锁阶梯" : "7-Game Unlock Roadmap"}</div>
          <div class="arc-roadmap-row">
            ${pass.games
              .map(
                (g) => `
              <button type="button" class="arc-road-node ${g.unlocked ? "unlocked" : ""} ${g.id === activeEntry.id ? "current" : ""}" data-road-game="${g.id}">
                <span style="font-size:18px">${g.icon}</span>
                <span style="font-size:11px;font-weight:800">${zh ? g.zh : g.en}</span>
                <span style="font-size:10px;color:${g.unlocked ? "#86efac" : "#fde047"}">${g.unlocked ? (zh ? "✅ 已解锁" : "✅ Open") : `🔒 ${g.req_xp} XP`}</span>
              </button>`
              )
              .join("")}
          </div>
        </div>
      </div>
    `;

    mount.querySelector("#btnArcGoEarnXp").onclick = () => {
      arcadeState.subGame = starterGame.id;
      persistSubGame(starterGame.id);
      renderArcadeView(root, ctx);
    };
    const btnDust = mount.querySelector("#btnArcDustUnlock");
    if (btnDust) {
      btnDust.onclick = async () => {
        btnDust.disabled = true;
        const res = await apiPost("/api/v1/arcade", { action: "unlock_game", game: activeEntry.id });
        if (!res.ok) {
          btnDust.disabled = false;
          ctx.toast(res.data.error || "Unlock failed");
          return;
        }
        if (res.data.profile) ctx.setProfile(res.data.profile);
        playJackpot(true);
        ctx.toast(zh ? `🔓 消耗 ${cost} 金粉，已永久解锁《${activeEntry.icon} ${activeEntry.zh}》！` : `🔓 Permanently unlocked ${activeEntry.en}!`);
        renderArcadeView(root, ctx);
      };
    }
    mount.querySelectorAll("[data-road-game]").forEach((btn) => {
      btn.onclick = () => {
        arcadeState.subGame = btn.dataset.roadGame;
        persistSubGame(btn.dataset.roadGame);
        renderArcadeView(root, ctx);
      };
    });
    return;
  }

  if (canUseChallengeTrial) {
    arcadeState.consumeChallengeTrial = true;
    ctx.toast(
      zh
        ? `🎯 好友踢馆特权：本局免费免锁体验《${activeEntry.icon} ${activeEntry.zh}》，完赛照常赚经验！`
        : `🎯 Challenge Trial: Free unlocked run of ${activeEntry.en} — XP earned normally!`
    );
  } else {
    arcadeState.consumeChallengeTrial = false;
  }

  if (arcadeState.subGame === "suika") {
    await mountSuikaGame(mount, ctx, arcadeState);
  } else if (arcadeState.subGame === "match") {
    await mountMatchGame(mount, ctx, arcadeState);
  } else if (arcadeState.subGame === "rush") {
    await mountRushGame(mount, ctx, arcadeState);
  } else if (arcadeState.subGame === "breaker") {
    await mountBreakerGame(mount, ctx, arcadeState);
  } else if (arcadeState.subGame === "survivors") {
    await mountSurvivorsGame(mount, ctx, arcadeState);
  } else if (arcadeState.subGame === "tower") {
    await mountTowerGame(mount, ctx, arcadeState);
  } else {
    await renderPeggleView(mount, ctx, { ...(pendingOpts || {}), challengeTrial: Boolean(arcadeState.consumeChallengeTrial) });
    arcadeState.consumeChallengeTrial = false;
  }
}
