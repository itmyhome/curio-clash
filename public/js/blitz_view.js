// 午夜鉴宝（Midnight Appraisal）—— Dark Academia 博物馆实拍画廊舞台 · 10 秒硬限时 · 无限畅玩（每日 3 轮计奖冲榜）
import { apiPost, hydrateClientCards, resolveImgUrl } from "./api.js";
import { describeArtifact, openArtifactDossierModal } from "./artifact_dossier.js";
import { playCardFlip, playHit, playJackpot } from "./duel_sfx.js";
import { deptLabel, esc, fmtCm, formatCardTitle, yearLabel } from "./i18n.js";
import { openBlitzFlexModal } from "./share_studio.js";

let blitzTimerId = null;
let lobbyPreviewCards = null;
let lobbyPreviewPromise = null;

function stopBlitzTimer() {
  if (blitzTimerId) {
    clearInterval(blitzTimerId);
    blitzTimerId = null;
  }
}

const ICON_CLOCK = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>`;
const ICON_RULER = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.3 8.7 8.7 21.3c-1 1-2.5 1-3.4 0l-2.6-2.6c-1-1-1-2.5 0-3.4L15.3 2.7c1-1 2.5-1 3.4 0l2.6 2.6c1 1 1 2.5 0 3.4Z"/><path d="m7.5 10.5 2 2"/><path d="m10.5 7.5 2 2"/><path d="m13.5 4.5 2 2"/><path d="m4.5 13.5 2 2"/></svg>`;
const ICON_HOURGLASS = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/></svg>`;

// 首屏画廊真实大都会镇馆 UR 双文物（异步水合真实图源、原名与分馆，保证图名 100% 一致）
const LOBBY_PREVIEW_IIDS = [3464, 9799];

function ensureLobbyPreview(onReady) {
  if (lobbyPreviewCards) return lobbyPreviewCards;
  if (!lobbyPreviewPromise) {
    lobbyPreviewPromise = hydrateClientCards(LOBBY_PREVIEW_IIDS)
      .then((map) => {
        lobbyPreviewCards = LOBBY_PREVIEW_IIDS.map((id) => map.get(id)).filter(Boolean);
        return lobbyPreviewCards;
      })
      .catch(() => {
        lobbyPreviewCards = [];
        return [];
      });
  }
  lobbyPreviewPromise.then(() => {
    if (typeof onReady === "function") onReady();
  });
  return null;
}

// 前端当前活跃局态（切 tab 不丢态；服务端 q_deadline 同步硬计时防作弊）
let blitzState = {
  phase: "lobby", // "lobby" | "question" | "reveal" | "ended"
  runToken: "",
  rankedRun: true,
  question: null,
  questionStartedAt: 0,
  questionLimitSec: 10,
  decisionToken: "",
  nextStep: 2,
  nextBankDust: 20,
  streak: 0,
  bankDust: 0,
  lastRevealed: null,
  milestones: [],
  busted: false,
  timedOut: false,
  lostDust: 0,
  cashedOut: false,
  dustWon: 0,
  busy: false,
};

/**
 * 博物馆黄铜拍卖号牌式 10 阶连胜阶梯（零原生 Emoji）
 */
function renderLadderBar(ladder, currentStreak, zh) {
  const steps = Array.isArray(ladder) && ladder.length ? ladder : [10, 20, 32, 48, 68, 95, 135, 185, 250, 350];
  return `
    <div class="gallery-ladder">
      ${steps.map((dust, idx) => {
        const s = idx + 1;
        const done = s <= currentStreak;
        const next = s === currentStreak + 1;
        const tag = s === 5 ? (zh ? "木箱" : "CRATE") : s === 10 ? (zh ? "红木" : "ROYAL") : "";
        return `
          <div class="gallery-rung ${done ? "done" : ""} ${next ? "next" : ""} ${tag ? "milestone" : ""}">
            <div class="gallery-rung-step">${String(s).padStart(2, "0")}${tag ? `<span class="gallery-rung-tag">${tag}</span>` : ""}</div>
            <div class="gallery-rung-val">+${dust}</div>
          </div>`;
      }).join("")}
    </div>`;
}

export function renderBlitzView(root, ctx) {
  stopBlitzTimer();

  const p = ctx.profile || {};
  const duelEnabled = p.features?.duel_enabled !== false;
  const bz = p.blitz || {
    runs_used_today: 0,
    runs_limit_daily: 3,
    runs_left_today: 3,
    ranked_runs_left_today: 3,
    unlimited_play: true,
    best_streak: 0,
    free_best_streak: 0,
    total_correct: 0,
    total_dust_won: 0,
    ladder: [10, 20, 32, 48, 68, 95, 135, 185, 250, 350],
  };
  const rankedLeft = Number(bz.ranked_runs_left_today ?? bz.runs_left_today ?? 0);
  const zh = ctx.lang === "zh";

  const headerBar = `
    <section class="gallery-header-strip">
      <div class="gallery-header-top">
        <div>
          <div class="gallery-kicker">${zh ? "GALLERY NO. 01 · MIDNIGHT APPRAISAL" : "GALLERY NO. 01 · MIDNIGHT APPRAISAL"}</div>
          <h2 class="gallery-heading">${zh ? "午夜鉴宝 · 10 秒真文物盲估" : "Midnight Appraisal"}</h2>
        </div>
        <div class="gallery-header-pills">
          <span class="pill gold">${rankedLeft > 0
            ? (zh ? `每日计奖 ${rankedLeft}/${bz.runs_limit_daily} 轮` : `${rankedLeft}/${bz.runs_limit_daily} Ranked`)
            : (zh ? "无限自由鉴宝" : "Unlimited Play")}</span>
          <span class="pill">${zh ? `冲榜纪录 ${bz.best_streak} 连` : `Best ${bz.best_streak}`}</span>
          ${bz.free_best_streak > bz.best_streak ? `<span class="pill">${zh ? `自由 ${bz.free_best_streak} 连` : `Free ${bz.free_best_streak}`}</span>` : ""}
          <button class="btn sec sm" id="btnBlitzRanks">${zh ? "排行榜" : "Rankings"}</button>
        </div>
      </div>
      ${renderLadderBar(bz.ladder, blitzState.phase === "lobby" ? 0 : blitzState.streak, zh)}
    </section>`;

  const submitAnswer = async (pick) => {
    if (blitzState.busy || blitzState.phase !== "question") return;
    stopBlitzTimer();
    blitzState.busy = true;
    root.querySelectorAll("[data-blitz-pick] button").forEach((b) => { b.disabled = true; });
    const res = await apiPost("/api/v1/blitz", {
      action: "answer",
      run_token: blitzState.runToken,
      pick,
    });
    blitzState.busy = false;
    if (!res.ok) {
      ctx.toast(res.data.error || "Submit failed");
      blitzState.phase = "lobby";
      return renderBlitzView(root, ctx);
    }
    if (res.data.profile) ctx.setProfile(res.data.profile);
    blitzState.lastRevealed = res.data.revealed;
    blitzState.milestones = res.data.milestones || [];

    if (res.data.correct) {
      blitzState.phase = "reveal";
      blitzState.streak = res.data.streak;
      blitzState.bankDust = res.data.bank_dust;
      blitzState.decisionToken = res.data.decision_token;
      blitzState.nextStep = res.data.next_step;
      blitzState.nextBankDust = res.data.next_bank_dust;
      playJackpot(res.data.streak >= 5);
      for (const ms of blitzState.milestones) {
        ctx.toast(zh ? ms.zh : ms.en);
      }
    } else {
      blitzState.phase = "ended";
      blitzState.busted = true;
      blitzState.timedOut = Boolean(res.data.timed_out);
      blitzState.streak = res.data.streak;
      blitzState.lostDust = res.data.lost_dust || 0;
      blitzState.bankDust = 0;
      ctx.track?.("run_complete", "blitz", { streak: res.data.streak, outcome: res.data.timed_out ? "timeout" : "bust" });
      playCardFlip(0);
    }
    if (root.querySelector(".gallery-ladder")) {
      renderBlitzView(root, ctx);
    }
  };

  // 阶段 1：Dark Academia 双文物画廊首屏（让真实大都会高清文物照成为唯一视觉主角！）
  if (blitzState.phase === "lobby") {
    const pair = ensureLobbyPreview(() => {
      if (blitzState.phase === "lobby" && root.querySelector(".appraisal-hero-stage")) {
        renderBlitzView(root, ctx);
      }
    });
    const leftCard = pair?.[0] || { iid: 3464, department: "Egyptian Art", short_title: "Heart Scarab of Hatnefer", img_url: resolveImgUrl(3464) };
    const rightCard = pair?.[1] || { iid: 9799, department: "Arms and Armor", short_title: "Colt Third Model Dragoon", img_url: resolveImgUrl(9799) };
    root.innerHTML = `
      ${headerBar}
      <section class="appraisal-hero-stage">
        <div class="appraisal-hero-copy">
          <div class="gallery-kicker">${zh ? "THE MET OPEN ACCESS · 24,081 件真实馆藏 · 零登录零氪金" : "THE MET OPEN ACCESS · 24,081 REAL ARTIFACTS · ZERO PAY-TO-WIN"}</div>
          <h1 class="appraisal-hero-title">
            ${zh ? "闭馆之后，凭直觉辨真章" : "Older or Bigger — Decide in 10 Seconds"}
          </h1>
          <p class="appraisal-hero-sub">
            ${zh
              ? "两件真实大都会馆藏隐藏尺寸与年代同台陈列。10 秒内凭策展眼力作答——前 3 轮计入每日奖金与排行，此后无限畅玩。"
              : "Two real Met Museum artifacts stand under the gallery lamps with scale and date concealed. Trust your eye in 10 seconds — 3 daily ranked runs, then unlimited play."}
          </p>
        </div>

        <div class="appraisal-preview-duet">
          <figure class="gallery-frame">
            <div class="gallery-frame-mat">
              <img src="${esc(leftCard.img_url)}" alt="${esc(formatCardTitle(leftCard, ctx.lang))}" loading="eager" />
            </div>
            <figcaption class="gallery-wall-label">
              <span class="gallery-label-wing">${esc(deptLabel(leftCard.department, ctx.lang))}</span>
              <strong class="gallery-label-title">${esc(formatCardTitle(leftCard, ctx.lang))}</strong>
              <span class="gallery-label-mystery">${zh ? "实物尺寸 · ??? cm" : "ACTUAL SCALE · ??? cm"}</span>
            </figcaption>
          </figure>

          <div class="wax-vs-seal" aria-hidden="true"><span>VS</span></div>

          <figure class="gallery-frame">
            <div class="gallery-frame-mat">
              <img src="${esc(rightCard.img_url)}" alt="${esc(formatCardTitle(rightCard, ctx.lang))}" loading="eager" />
            </div>
            <figcaption class="gallery-wall-label">
              <span class="gallery-label-wing">${esc(deptLabel(rightCard.department, ctx.lang))}</span>
              <strong class="gallery-label-title">${esc(formatCardTitle(rightCard, ctx.lang))}</strong>
              <span class="gallery-label-mystery">${zh ? "创作年代 · ??? 年" : "DATE OF ORIGIN · ???"}</span>
            </figcaption>
          </figure>
        </div>

        <div class="appraisal-hero-actions">
          <button class="btn appraisal-cta-btn" id="btnStartBlitz" ${blitzState.busy ? "disabled" : ""}>
            ${rankedLeft > 0
              ? (zh ? `开启 10 秒午夜鉴宝（计奖第 ${bz.runs_used_today + 1}/${bz.runs_limit_daily} 轮）` : `Begin 10s Appraisal (Ranked ${bz.runs_used_today + 1}/${bz.runs_limit_daily})`)
              : (zh ? "开启无限自由鉴宝（不限次数）" : "Begin Unlimited Free Appraisal")}
          </button>
          <button class="btn sec" id="btnBlitzToTour">
            ${duelEnabled
              ? (zh ? "前往展柜盲斗" : "Enter Blind Duel")
              : (zh ? "进入世界巡展（策略肉鸽）" : "Enter World Tour Run")}
          </button>
        </div>

        <div class="appraisal-steps-bar" aria-label="${zh ? "3 步玩法说明" : "How Midnight Appraisal Works"}">
          <div class="appraisal-step-item">
            <span class="appraisal-step-num">01</span>
            <div>
              <strong>${zh ? "10 秒凭直觉二选一" : "10s Older or Bigger"}</strong>
              <span>${zh ? "隐藏年代与尺寸，服务端硬计时" : "Date & scale sealed on server"}</span>
            </div>
          </div>
          <div class="appraisal-step-item">
            <span class="appraisal-step-num">02</span>
            <div>
              <strong>${zh ? "连胜翻倍领大箱" : "Streak Milestones"}</strong>
              <span>${zh ? "5 连送免费木箱 · 10 连送红木箱" : "5-streak Crate · 10-streak Mahogany"}</span>
            </div>
          </div>
          <div class="appraisal-step-item">
            <span class="appraisal-step-num">03</span>
            <div>
              <strong>${zh ? "随时见好就收保底" : "Cash Out Anytime"}</strong>
              <span>${zh ? "答错清空本轮奖池 · 揭晓暂停看史料" : "Wrong pick busts pot · Pause to read"}</span>
            </div>
          </div>
        </div>

        <div class="appraisal-foot-notes">
          <span>${zh ? "10 秒服务端硬限时防查表" : "10s server-enforced clock"}</span>
          <span>·</span>
          <span>${zh ? `5 连胜木箱 ${bz.crate5_claimed_today ? "(今日已领)" : ""} / 10 连胜红木箱 ${bz.mah10_claimed_today ? "(今日已领)" : ""}` : `5-Streak Crate / 10-Streak Mahogany`}</span>
          <span>·</span>
          <span>${zh ? "揭晓后暂停计时，畅读大都会原档" : "Timer pauses on reveal for full dossiers"}</span>
        </div>
      </section>`;

    root.querySelector("#btnBlitzRanks").onclick = () => {
      ctx.preferredLeaderboardBoard = "blitz";
      ctx.navigate("leaderboard");
    };
    root.querySelector("#btnBlitzToTour").onclick = () => ctx.navigate(duelEnabled ? "duel" : "balatro");
    const startBtn = root.querySelector("#btnStartBlitz");
    if (startBtn) {
      startBtn.onclick = async () => {
        if (blitzState.busy) return;
        blitzState.busy = true;
        startBtn.disabled = true;
        const res = await apiPost("/api/v1/blitz", { action: "start" });
        blitzState.busy = false;
        if (!res.ok) {
          startBtn.disabled = false;
          return ctx.toast(res.data.error || "Failed to start blitz");
        }
        if (res.data.profile) ctx.setProfile(res.data.profile);
        ctx.track?.("run_start", "blitz", { ranked: res.data.ranked_run !== false });
        blitzState = {
          phase: "question",
          runToken: res.data.run_token,
          rankedRun: res.data.ranked_run !== false,
          question: res.data.question,
          questionStartedAt: Date.now(),
          questionLimitSec: Number(res.data.question?.time_limit_sec) || 10,
          decisionToken: "",
          nextStep: 2,
          nextBankDust: res.data.ranked_run !== false ? 20 : 0,
          streak: 0,
          bankDust: 0,
          lastRevealed: null,
          milestones: [],
          busted: false,
          timedOut: false,
          lostDust: 0,
          cashedOut: false,
          dustWon: 0,
          busy: false,
        };
        playCardFlip(2);
        renderBlitzView(root, ctx);
      };
    }
    return;
  }

  // 阶段 2：10 秒限时鉴宝画廊对决
  if (blitzState.phase === "question" && blitzState.question) {
    const q = blitzState.question;
    const isSize = q.q_type === "size";
    const infoL = describeArtifact(q.left, ctx.lang);
    const infoR = describeArtifact(q.right, ctx.lang);
    const limitMs = blitzState.questionLimitSec * 1000;
    const initRemMs = Math.max(0, limitMs - (Date.now() - blitzState.questionStartedAt));
    const initSecStr = (initRemMs / 1000).toFixed(1);
    const initPct = Math.max(0, Math.min(100, (initRemMs / limitMs) * 100));

    const renderContender = (card, info, sideKey) => {
      const displayTitle = formatCardTitle(card, ctx.lang);
      return `
      <article class="gallery-case" data-blitz-pick="${sideKey}" role="button" tabindex="0">
        <div class="gallery-case-meta">
          <span class="badge tier-${esc(card.tier)}">${card.iconic ? "ICONIC · " : ""}${esc(card.tier)}</span>
          <span class="gallery-case-wing">${esc(deptLabel(card.department, ctx.lang))}</span>
        </div>
        <div class="gallery-frame-mat question-mat">
          <img src="${esc(card.img_url)}" alt="${esc(displayTitle)}" />
        </div>
        <div class="gallery-mystery-strip">
          ${isSize
            ? `${ICON_RULER} <span>${zh ? "实物尺寸：??? cm" : "REAL SCALE: ??? cm"}</span>`
            : `${ICON_HOURGLASS} <span>${zh ? "创作年代：???" : "CREATION DATE: ???"}</span>`}
        </div>
        <h3 class="gallery-case-title">${esc(displayTitle)}</h3>
        <div class="gallery-case-note">${esc(zh ? info.shortTagZh : info.shortTagEn)}</div>
        <button class="btn ${sideKey === "left" ? "" : "sec"} gallery-pick-btn" ${blitzState.busy ? "disabled" : ""}>
          ${sideKey === "left"
            ? (isSize ? (zh ? "选左侧 · 实物更巨型" : "Select Left · Larger") : (zh ? "选左侧 · 年代更古老" : "Select Left · Older"))
            : (isSize ? (zh ? "选右侧 · 实物更巨型" : "Select Right · Larger") : (zh ? "选右侧 · 年代更古老" : "Select Right · Older"))}
        </button>
      </article>`;
    };

    root.innerHTML = `
      ${headerBar}
      <section class="panel gallery-duel-panel">
        <div class="gallery-prompt-head">
          <div class="gallery-prompt-top">
            <span class="badge tier-UR">${zh ? `第 ${q.step} 题 · ${blitzState.streak} 连胜` : `Exhibit ${q.step} · ${blitzState.streak} Streak`}</span>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
              <span id="blitzClockText" class="gallery-clock-pill ${initRemMs <= 3500 ? "urgent" : ""}">
                ${ICON_CLOCK} <span>${initSecStr}s</span>
              </span>
              ${blitzState.rankedRun
                ? `<span class="gallery-pot-hint">${zh ? `答对奖池 +${q.next_bank_dust} 金粉` : `Pot → +${q.next_bank_dust} Dust`}</span>`
                : `<span class="gallery-pot-hint">${zh ? "自由挑战模式" : "Free Play"}</span>`}
            </div>
          </div>
          <div class="gallery-timer-track">
            <div id="blitzTimerFill" class="gallery-timer-fill ${initRemMs <= 3500 ? "urgent" : ""}" style="width:${initPct}%"></div>
          </div>
          <h2 class="gallery-question-title">
            ${isSize
              ? (zh ? "哪一件馆藏的【真实物理尺寸】更巨型？" : "Which real artifact is PHYSICALLY LARGER?")
              : (zh ? "哪一件馆藏的【历史年代】更古老？" : "Which real artifact is OLDER in history?")}
          </h2>
        </div>

        <div class="blitz-arena">
          ${renderContender(q.left, infoL, "left")}
          <div class="wax-vs-seal"><span>VS</span></div>
          ${renderContender(q.right, infoR, "right")}
        </div>
      </section>`;

    root.querySelector("#btnBlitzRanks").onclick = () => {
      stopBlitzTimer();
      ctx.preferredLeaderboardBoard = "blitz";
      ctx.navigate("leaderboard");
    };

    root.querySelectorAll("[data-blitz-pick]").forEach((cardEl) => {
      cardEl.onclick = () => submitAnswer(cardEl.dataset.blitzPick);
    });

    if (initRemMs <= 0) {
      submitAnswer("timeout");
      return;
    }

    let lastBeepSec = 4;
    blitzTimerId = setInterval(() => {
      if (!document.body.contains(root) || !root.querySelector("#blitzTimerFill") || blitzState.phase !== "question") {
        stopBlitzTimer();
        return;
      }
      const remMs = Math.max(0, limitMs - (Date.now() - blitzState.questionStartedAt));
      const pct = Math.max(0, Math.min(100, (remMs / limitMs) * 100));
      const secStr = (remMs / 1000).toFixed(1);
      const urgent = remMs <= 3500;
      const fillEl = root.querySelector("#blitzTimerFill");
      const txtEl = root.querySelector("#blitzClockText");
      if (fillEl) {
        fillEl.style.width = `${pct}%`;
        fillEl.classList.toggle("urgent", urgent);
      }
      if (txtEl) {
        txtEl.innerHTML = `${ICON_CLOCK} <span>${secStr}s</span>`;
        txtEl.classList.toggle("urgent", urgent);
      }
      const ceilSec = Math.ceil(remMs / 1000);
      if (ceilSec >= 1 && ceilSec <= 3 && ceilSec < lastBeepSec) {
        lastBeepSec = ceilSec;
        playHit(false);
      }
      if (remMs <= 0) {
        stopBlitzTimer();
        submitAnswer("timeout");
      }
    }, 100);
    return;
  }

  // 阶段 3（答对揭晓 + 暂停计时看百科）或 阶段 4（结算）
  const rev = blitzState.lastRevealed;
  const isSize = rev?.q_type === "size";
  const isRevealContinue = blitzState.phase === "reveal";

  const renderRevealedSide = (card, sideKey) => {
    const info = describeArtifact(card, ctx.lang);
    const isWin = rev.winner === sideKey;
    const isPick = rev.pick === sideKey;
    const displayTitle = formatCardTitle(card, ctx.lang);
    return `
      <article class="gallery-case revealed ${isWin ? "is-winner" : (isPick ? "is-wrong" : "")}">
        <div class="gallery-case-meta">
          <span class="badge ${isWin ? "reveal-win-tag" : (isPick ? "reveal-wrong-tag" : "")}">
            ${isWin
              ? (isSize ? (zh ? "真实更巨型" : "ACTUALLY LARGER") : (zh ? "真实更古老" : "ACTUALLY OLDER"))
              : (isPick ? (zh ? "你的选择" : "YOUR PICK") : (zh ? "对比馆藏" : "CONTENDER"))}
          </span>
          <span class="badge tier-${esc(card.tier)}">${card.iconic ? "ICONIC · " : ""}${esc(card.tier)}</span>
        </div>
        <div class="gallery-frame-mat question-mat">
          <img src="${esc(card.img_url)}" alt="${esc(displayTitle)}" />
        </div>
        <div class="gallery-plaque-reveal ${isWin ? "win" : ""}">
          <div class="gallery-plaque-num">
            ${isSize ? fmtCm(card.max_dim_cm) : esc(yearLabel(card.year_display, ctx.lang))}
          </div>
          <div class="gallery-plaque-sub">
            ${isSize ? esc(zh ? info.scale.shortZh : info.scale.shortEn) : esc(info.era)}
          </div>
        </div>
        <h3 class="gallery-case-title">${esc(displayTitle)}</h3>
        <div class="gallery-case-desc">${esc(zh ? info.summaryZh : info.summaryEn)}</div>
        <button class="btn sec sm" data-inspect-blitz="${sideKey}" style="width:100%">
          ${zh ? "查阅完整大都会策展档案" : "Inspect Full Met Dossier"}
        </button>
      </article>`;
  };

  root.innerHTML = `
    ${headerBar}
    <section class="panel gallery-duel-panel" style="border-color:${blitzState.busted ? "rgba(194,75,75,.55)" : "rgba(212,175,99,.52)"}">
      <div class="gallery-verdict-head">
        ${isRevealContinue ? `
          <h2 class="gallery-verdict-title win">
            ${blitzState.rankedRun
              ? (zh ? `鉴定命中 · ${blitzState.streak} 连胜（奖池 +${blitzState.bankDust} 金粉）` : `APPRAISAL CONFIRMED · ${blitzState.streak}-Streak (+${blitzState.bankDust} Dust)`)
              : (zh ? `鉴定命中 · 自由模式 ${blitzState.streak} 连胜` : `APPRAISAL CONFIRMED · Free Play ${blitzState.streak}-Streak`)}
          </h2>
          <p class="gallery-verdict-sub">
            ${isSize
              ? (zh ? `真实尺寸相差 ${rev.diff_value} 倍 · 计时已暂停，可先翻阅档案再决定落袋或继续。` : `Actual scale ratio: ${rev.diff_value}× · Clock paused — read dossiers before deciding.`)
              : (zh ? `历史年代相隔 ${rev.diff_value} 年 · 计时已暂停，可先翻阅档案再决定落袋或继续。` : `Historical gap: ${rev.diff_value} years · Clock paused — read dossiers before deciding.`)}
          </p>
        ` : blitzState.cashedOut ? `
          <h2 class="gallery-verdict-title gold">
            ${blitzState.dustWon > 0
              ? (zh ? `见好就收 · ${blitzState.streak} 连胜落袋 +${blitzState.dustWon} 金粉` : `CASHED OUT · ${blitzState.streak}-Streak (+${blitzState.dustWon} Dust)`)
              : (zh ? `自由鉴宝收官 · 达成 ${blitzState.streak} 连胜` : `FREE RUN COMPLETE · ${blitzState.streak}-Streak`)}
          </h2>
          <p class="gallery-verdict-sub">
            ${zh ? "精准策展眼力！可导出 3:4 竖版文物对比档案图分享给好友。" : "Sharp museum instincts — export your 3:4 comparison dossier to share."}
          </p>
        ` : `
          <h2 class="gallery-verdict-title bust">
            ${blitzState.timedOut
              ? (zh ? `超时止步 ${blitzState.streak} 连胜${blitzState.lostDust ? `（错失 ${blitzState.lostDust} 金粉）` : ""}` : `TIME EXPIRED at ${blitzState.streak}-Streak${blitzState.lostDust ? ` (Lost ${blitzState.lostDust} Dust)` : ""}`)
              : (zh ? `判断失误 · 止步 ${blitzState.streak} 连胜${blitzState.lostDust ? `（错失 ${blitzState.lostDust} 金粉）` : ""}` : `MISAPPRAISED at ${blitzState.streak}-Streak${blitzState.lostDust ? ` (Lost ${blitzState.lostDust} Dust)` : ""}`)}
          </h2>
          <p class="gallery-verdict-sub">
            ${isSize
              ? (zh ? `两件馆藏真实尺寸竟相差 ${rev.diff_value} 倍 — 导出这张对比图考考朋友吧。` : `Actual physical scale differed by ${rev.diff_value}× — save this comparison to test friends.`)
              : (zh ? `两件馆藏年代竟相隔 ${rev.diff_value} 年 — 导出这张对比图考考朋友吧。` : `Actual dates differed by ${rev.diff_value} years — save this comparison to test friends.`)}
          </p>
        `}
      </div>

      ${blitzState.milestones?.length ? `
        <div class="gallery-milestone-strip">
          ${blitzState.milestones.map((m) => esc(zh ? m.zh : m.en)).join(" · ")}
        </div>` : ""}

      <div class="gallery-verdict-actions">
        ${isRevealContinue ? `
          <button class="btn sec" id="btnCashoutNow">
            ${blitzState.rankedRun
              ? (zh ? `见好就收 · 落袋 +${blitzState.bankDust} 金粉` : `Cash Out +${blitzState.bankDust} Dust`)
              : (zh ? `结束本轮（${blitzState.streak} 连胜）` : `Finish Run (${blitzState.streak}-Streak)`)}
          </button>
          <button class="btn" id="btnPushNext">
            ${blitzState.rankedRun
              ? (zh ? `继续冲第 ${blitzState.nextStep} 题（10s · +${blitzState.nextBankDust} 金粉）` : `Next Exhibit #${blitzState.nextStep} (10s · +${blitzState.nextBankDust} Dust)`)
              : (zh ? `继续冲第 ${blitzState.nextStep} 题（10s）` : `Next Exhibit #${blitzState.nextStep} (10s)`)}
          </button>
          <button class="btn sec sm" id="btnBlitzSharePng">${zh ? "保存对比图" : "Save Poster"}</button>
        ` : `
          <button class="btn" id="btnBlitzAgain">
            ${rankedLeft > 0
              ? (zh ? `再来一轮（计奖剩 ${rankedLeft}/${bz.runs_limit_daily}）` : `Play Again (${rankedLeft}/${bz.runs_limit_daily} Ranked)`)
              : (zh ? "无限畅玩 · 再来一轮" : "Play Again (Unlimited)")}
          </button>
          <button class="btn sec" id="btnBlitzSharePng">
            ${zh ? "导出对比档案图 (PNG)" : "Export Comparison Poster"}
          </button>
          <button class="btn sec" id="btnBlitzBackLobby">${zh ? "返回画廊" : "Gallery Lobby"}</button>
        `}
      </div>

      ${rev ? `
        <div class="blitz-arena">
          ${renderRevealedSide(rev.left, "left")}
          <div class="wax-vs-seal"><span>${isSize ? "CM" : "YR"}</span></div>
          ${renderRevealedSide(rev.right, "right")}
        </div>` : ""}
    </section>`;

  root.querySelector("#btnBlitzRanks").onclick = () => {
    ctx.preferredLeaderboardBoard = "blitz";
    ctx.navigate("leaderboard");
  };

  if (rev) {
    root.querySelectorAll("[data-inspect-blitz]").forEach((btn) => {
      btn.onclick = () => {
        const card = btn.dataset.inspectBlitz === "left" ? rev.left : rev.right;
        openArtifactDossierModal(card, ctx);
      };
    });
  }

  const shareBtn = root.querySelector("#btnBlitzSharePng");
  if (shareBtn && rev) {
    shareBtn.onclick = () => openBlitzFlexModal({
      revealed: rev,
      streak: blitzState.streak,
      dustWon: blitzState.dustWon || blitzState.bankDust,
      lostDust: blitzState.lostDust,
      busted: blitzState.busted,
      cashedOut: blitzState.cashedOut,
    }, ctx);
  }

  const pushBtn = root.querySelector("#btnPushNext");
  if (pushBtn) {
    pushBtn.onclick = async () => {
      if (blitzState.busy) return;
      blitzState.busy = true;
      pushBtn.disabled = true;
      const res = await apiPost("/api/v1/blitz", { action: "next", run_token: blitzState.decisionToken });
      blitzState.busy = false;
      if (!res.ok) {
        pushBtn.disabled = false;
        return ctx.toast(res.data.error || "Failed to load next round");
      }
      blitzState.phase = "question";
      blitzState.runToken = res.data.run_token;
      blitzState.question = res.data.question;
      blitzState.questionStartedAt = Date.now();
      blitzState.questionLimitSec = Number(res.data.question?.time_limit_sec) || 10;
      blitzState.decisionToken = "";
      blitzState.milestones = [];
      playCardFlip(2);
      renderBlitzView(root, ctx);
    };
  }

  const cashBtn = root.querySelector("#btnCashoutNow");
  if (cashBtn) {
    cashBtn.onclick = async () => {
      if (blitzState.busy) return;
      blitzState.busy = true;
      cashBtn.disabled = true;
      const res = await apiPost("/api/v1/blitz", { action: "cashout", run_token: blitzState.decisionToken });
      blitzState.busy = false;
      if (!res.ok) {
        cashBtn.disabled = false;
        return ctx.toast(res.data.error || "Cashout failed");
      }
      if (res.data.profile) ctx.setProfile(res.data.profile);
      blitzState.phase = "ended";
      blitzState.cashedOut = true;
      blitzState.dustWon = res.data.dust_won;
      blitzState.decisionToken = "";
      ctx.track?.("run_complete", "blitz", { streak: blitzState.streak, outcome: "cashout" });
      playJackpot(true);
      ctx.toast(res.data.dust_won > 0
        ? (zh ? `见好就收！+${res.data.dust_won} 修复金粉已安全落袋！` : `Cashed out +${res.data.dust_won} Dust!`)
        : (zh ? `自由鉴宝完成！本轮达成 ${blitzState.streak} 连胜！` : `Free run finished at ${blitzState.streak}-Streak!`));
      renderBlitzView(root, ctx);
    };
  }

  const backBtn = root.querySelector("#btnBlitzBackLobby");
  if (backBtn) {
    backBtn.onclick = () => {
      blitzState.phase = "lobby";
      renderBlitzView(root, ctx);
    };
  }

  const againBtn = root.querySelector("#btnBlitzAgain");
  if (againBtn) {
    againBtn.onclick = async () => {
      if (blitzState.busy) return;
      blitzState.busy = true;
      againBtn.disabled = true;
      const res = await apiPost("/api/v1/blitz", { action: "start" });
      blitzState.busy = false;
      if (!res.ok) {
        againBtn.disabled = false;
        return ctx.toast(res.data.error || "Failed to start new run");
      }
      if (res.data.profile) ctx.setProfile(res.data.profile);
      ctx.track?.("run_start", "blitz", { ranked: res.data.ranked_run !== false, replay: true });
      blitzState = {
        phase: "question",
        runToken: res.data.run_token,
        rankedRun: res.data.ranked_run !== false,
        question: res.data.question,
        questionStartedAt: Date.now(),
        questionLimitSec: Number(res.data.question?.time_limit_sec) || 10,
        decisionToken: "",
        nextStep: 2,
        nextBankDust: res.data.ranked_run !== false ? 20 : 0,
        streak: 0,
        bankDust: 0,
        lastRevealed: null,
        milestones: [],
        busted: false,
        timedOut: false,
        lostDust: 0,
        cashedOut: false,
        dustWon: 0,
        busy: false,
      };
      playCardFlip(2);
      renderBlitzView(root, ctx);
    };
  }
}
