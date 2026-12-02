// ⚡ 玩法 4：6 位房间码 · DC 好友双人心理约战房（同步暗牌 Ban 1 + 4 卡优先级队列 + 馆长暗招 + 公开处刑战报 PNG）
import { apiGet, apiPost, boutCombatHintHtml, cardCombatHintHtml } from "./api.js";
import { describeArtifact, openArtifactDossierModal } from "./artifact_dossier.js";
import { playCardFlip, playJackpot } from "./duel_sfx.js";
import { L, deptLabel, esc, sizeBadge, yearLabel } from "./i18n.js";
import { mountShareStudio } from "./share_studio.js";

const TACTIC_CHOICES = [
  { id: "", icon: "—", zh: "不使用暗招", en: "No Tactic" },
  { id: "glass", icon: "🛡️", zh: "加厚玻璃 (+18% HP)", en: "Reinforce Glass (+18% HP)" },
  { id: "flash", icon: "📸", zh: "闪光偷袭 (R1必先必暴)", en: "Flash Photo (R1 First+Crit)" },
  { id: "bluff", icon: "🪞", zh: "展台调包 (废除词条)", en: "Pedestal Bluff (Nullify Mod)" },
  { id: "double", icon: "🔥", zh: "孤注一掷 (2分翻盘!)", en: "Double Stakes (2 pts!)" },
];

let activeRoom = null;
let pollTimer = null;
let myBanIid = null;
let myOrder4 = []; // [1st, 2nd, 3rd, backup4th]
let myTacticId = "";
let myTacticSlot = 1;
let busy = false;

export function stopRoomPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

export async function joinRoomByCode(code, root, ctx, modeSwitcherHtml = "") {
  const clean = String(code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!clean) return;
  const res = await apiPost("/api/v1/room", { action: "join", code: clean });
  if (!res.ok) {
    ctx.toast(res.data.error || (ctx.lang === "zh" ? "房间不存在或已满员" : "Room not found or full"));
    return renderRoomView(root, ctx, modeSwitcherHtml);
  }
  activeRoom = res.data.room;
  myBanIid = null;
  myOrder4 = [];
  myTacticId = "";
  myTacticSlot = 1;
  playCardFlip(2);
  renderRoomView(root, ctx, modeSwitcherHtml);
}

export function renderRoomView(root, ctx, modeSwitcherHtml = "") {
  stopRoomPolling();
  const zh = ctx.lang === "zh";

  const startAutoPoll = (code) => {
    stopRoomPolling();
    pollTimer = setInterval(async () => {
      if (!activeRoom || activeRoom.code !== code || !document.body.contains(root)) {
        stopRoomPolling();
        return;
      }
      const r = await apiGet(`/api/v1/room?code=${encodeURIComponent(code)}`);
      if (!r.ok || !r.data.room) return;
      const next = r.data.room;
      const changed =
        next.status !== activeRoom.status ||
        next.opp_submitted !== activeRoom.opp_submitted ||
        next.guest_name !== activeRoom.guest_name;
      if (changed) {
        activeRoom = next;
        if (next.status === "RESOLVED") playJackpot(true);
        else playCardFlip(2);
        renderRoomView(root, ctx, modeSwitcherHtml);
      }
    }, 3000);
  };

  // 1. 约战房大厅：建房 / 输 6 位码进房
  if (!activeRoom) {
    root.innerHTML = `
      ${modeSwitcherHtml}
      <div class="panel" style="border-color:rgba(88,166,255,.5)">
        <h3 style="margin:0 0 4px;color:#93c5fd">⚡ ${zh ? "6 位房间码 · DC 好友双人心理约战" : "6-Digit Room Code · 1v1 Friend Mind-Game Duel"}</h3>
        <div style="font-size:12px;color:var(--muted);margin-bottom:14px">
          ${zh
            ? "双方同步明牌 Ban 1 + 暗排 4 卡顺位（3 主力 + 1 替补防被 Ban！）+ 暗扣馆长暗招，同时揭晓结果，直接生成「公开处刑战报 PNG」甩回 Discord 群！新朋友 0 卡也能自动租借博物馆公开展柜 3 秒参战！"
            : "Simultaneous Ban 1 + 4-Card Priority Queue (3 Starters + 1 Backup) + Secret Tactic! Zero-card newcomers auto-borrow a Museum Loaner hand to play in 3 seconds!"}
        </div>

        <div class="room-lobby-grid">
          <div class="room-box">
            <div style="font-size:32px;margin-bottom:6px">🏟️</div>
            <strong style="font-size:16px;color:var(--gold)">${zh ? "我是房主 · 一键建房" : "Host a Private Room"}</strong>
            <p style="font-size:12px;color:var(--muted);margin:6px 0 14px">
              ${zh ? "生成 6 位房间码与直达链接发给 Discord 群友，好友进房后双方同步博弈（房间 24 小时有效）" : "Generate a 6-digit code & direct link for Discord — friends join anytime within 24h!"}
            </p>
            <button class="btn" id="btnCreateRoom" style="width:100%">⚡ ${zh ? "创建 6 位码约战房" : "Create 6-Digit Room"}</button>
          </div>

          <div class="room-box">
            <div style="font-size:32px;margin-bottom:6px">🔑</div>
            <strong style="font-size:16px;color:#93c5fd">${zh ? "输好友房间码 · 3 秒踢馆" : "Join Friend's Room"}</strong>
            <p style="font-size:12px;color:var(--muted);margin:6px 0 12px">
              ${zh ? "输入好友发给你的 6 位房间码，立即进入双向心理博弈舞台！" : "Enter your friend's 6-character code to clash head-to-head!"}
            </p>
            <div style="display:flex;gap:8px">
              <input class="input" id="roomCodeInput" maxlength="8" placeholder="${zh ? "例：M7K4P9" : "e.g. M7K4P9"}" style="text-transform:uppercase;letter-spacing:2px;font-weight:900;text-align:center" />
              <button class="btn blue" id="btnJoinRoom" style="white-space:nowrap">🚀 ${zh ? "加入" : "Join"}</button>
            </div>
          </div>
        </div>
      </div>`;

    root.querySelector("#btnCreateRoom").onclick = async () => {
      if (busy) return;
      busy = true;
      const res = await apiPost("/api/v1/room", { action: "create" });
      busy = false;
      if (!res.ok) return ctx.toast(res.data.error || "Failed to create room");
      activeRoom = res.data.room;
      myBanIid = null;
      myOrder4 = [];
      myTacticId = "";
      myTacticSlot = 1;
      playCardFlip(2);
      renderRoomView(root, ctx, modeSwitcherHtml);
    };
    const doJoin = () => joinRoomByCode(root.querySelector("#roomCodeInput").value, root, ctx, modeSwitcherHtml);
    root.querySelector("#btnJoinRoom").onclick = doJoin;
    root.querySelector("#roomCodeInput").onkeydown = (e) => { if (e.key === "Enter") doJoin(); };
    return;
  }

  const room = activeRoom;
  const refQ = ctx.profile?.ref_code ? `?ref=${encodeURIComponent(ctx.profile.ref_code)}` : "";
  const inviteUrl = `${location.origin}/room/${encodeURIComponent(room.code)}${refQ}`;

  // 2. 等待好友进房阶段（WAITING）
  if (room.status === "WAITING") {
    root.innerHTML = `
      ${modeSwitcherHtml}
      <div class="panel" style="border-color:var(--gold);text-align:center;padding:26px 16px">
        <div class="badge tier-UR" style="margin-bottom:8px">⏳ ${zh ? "等待好友加入（每 3 秒自动检测）" : "Waiting for Opponent (Auto-polling every 3s)"}</div>
        <h2 style="margin:4px 0 8px;color:#fff">${zh ? "把下面 6 位暗号甩进 Discord 约战！" : "Drop This 6-Digit Room Code in Discord!"}</h2>
        <div class="room-code-big">${esc(room.code)}</div>
        <div style="max-width:520px;margin:12px auto;display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
          <button class="btn" id="btnCopyRoomInvite">📋 ${zh ? "复制 Discord 约战文案 + 链接" : "Copy Discord Challenge Link"}</button>
          <button class="btn sec" id="btnPollRoomNow">🔄 ${zh ? "手动刷新" : "Refresh"}</button>
          <button class="btn danger sm" id="btnLeaveRoom">✕ ${zh ? "返回大厅" : "Leave"}</button>
        </div>
        <div style="font-size:12px;color:var(--muted);margin-top:8px">
          ${zh ? `直达链接：${esc(inviteUrl)} · 好友点开免登录 3 秒即可和你对撞！` : `Direct link: ${esc(inviteUrl)} — zero login needed!`}
        </div>
      </div>`;

    root.querySelector("#btnCopyRoomInvite").onclick = async () => {
      const txt = zh
        ? `⚔️ 来奇珍对撞 1v1 心理约战！房间码：【${room.code}】\n点链接免登录 3 秒开打：${inviteUrl}`
        : `⚔️ Challenge me in a Curio Clash 1v1 Mind-Game Duel! Room Code: [${room.code}]\nPlay instantly (zero login): ${inviteUrl}`;
      try { await navigator.clipboard.writeText(txt); } catch {}
      ctx.toast(zh ? "📋 约战文案与直达链接已复制！直接发给 Discord 好友" : "📋 Challenge invite copied!");
    };
    root.querySelector("#btnPollRoomNow").onclick = async () => {
      const r = await apiGet(`/api/v1/room?code=${encodeURIComponent(room.code)}`);
      if (r.ok && r.data.room) {
        activeRoom = r.data.room;
        renderRoomView(root, ctx, modeSwitcherHtml);
      }
    };
    root.querySelector("#btnLeaveRoom").onclick = () => {
      stopRoomPolling();
      activeRoom = null;
      renderRoomView(root, ctx, modeSwitcherHtml);
    };
    startAutoPoll(room.code);
    return;
  }

  // 3. 双方同步心理博弈阶段（PLANNING）
  if (room.status === "PLANNING") {
    const oppName = room.role === "host" ? room.guest_name : room.host_name;
    const readyToSubmit = myBanIid !== null && myOrder4.length === 4 && !room.my_submitted && !busy;

    root.innerHTML = `
      ${modeSwitcherHtml}
      <div class="panel" style="border-color:rgba(245,197,66,.55)">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
          <div>
            <strong style="font-size:17px;color:var(--gold)">⚡ ${zh ? `约战房 #${esc(room.code)} · 同步暗牌心理博弈` : `Room #${esc(room.code)} · Simultaneous Mind-Game`}</strong>
            <div style="font-size:12px;color:var(--muted)">
              ${zh ? `对手：${esc(oppName)} · ` : `Opponent: ${esc(oppName)} · `}
              <span style="color:${room.opp_submitted ? "#4ade80" : "#facc15"}">
                ${room.opp_submitted ? (zh ? "✅ 对手已锁阵等待开牌！" : "✅ Opponent locked in!") : (zh ? "⏳ 对手正在布阵思考中…" : "⏳ Opponent thinking…")}
              </span>
            </div>
          </div>
          <button class="btn sec sm" id="btnLeavePlan">← ${zh ? "退出房间" : "Leave"}</button>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
          ${(room.modifiers || []).map((m, idx) => `
            <span class="badge" style="padding:5px 9px;border-color:rgba(88,166,255,.4)">
              ${zh ? `第 ${idx + 1} 场词条：` : `Bout ${idx + 1}: `}
              <strong style="color:var(--gold)">${esc(L(m, "name", ctx.lang))}</strong>
            </span>`).join("")}
        </div>

        ${room.my_submitted ? `
          <div class="unlock-banner" style="text-align:center;padding:16px">
            <strong style="font-size:15px;color:#4ade80">✅ ${zh ? "你的心理博弈方案已加密锁定！" : "Your Mind-Game Lineup is Locked In!"}</strong>
            <div style="font-size:12px;color:var(--muted);margin-top:4px">
              ${zh ? `正在等待 ${esc(oppName)} 提交方案（每 3 秒自动检测，双方锁阵瞬间立刻揭晓公开处刑战报！）` : `Waiting for ${esc(oppName)} to lock in (auto-polling every 3s)…`}
            </div>
          </div>
        ` : `
          <div style="font-size:13px;font-weight:800;color:#fca5a5;margin-bottom:6px">
            1️⃣ ${zh ? `点击对手 1 张手牌进行精准 Ban 杀（${myBanIid ? "已选 1/1 ✅" : "请选 1 张"}）` : `Click 1 opponent card to BAN (${myBanIid ? "1/1 ✅" : "pick 1"})`}
          </div>
          <div class="grid5" style="margin-bottom:14px">
            ${room.opp_hand.map((c) => {
              const isBanned = myBanIid === c.iid;
              const info = describeArtifact(c, ctx.lang);
              return `
                <div class="card clickable tier-${esc(c.tier)} ${isBanned ? "banned" : ""}" data-room-ban="${c.iid}">
                  ${isBanned ? `<div class="order-tag" style="background:var(--red);color:#fff">BAN</div>` : ""}
                  <div style="display:flex;justify-content:space-between;margin-bottom:4px">
                    <span class="badge tier-${esc(c.tier)}">${esc(c.tier)}</span>
                    <span style="font-size:11px;color:var(--muted)">${esc(yearLabel(c.year_display, ctx.lang))}</span>
                  </div>
                  <img src="${esc(c.img_url)}" alt="${esc(c.short_title)}" style="height:110px" />
                  <div class="title" style="font-size:12px;min-height:30px">${esc(c.short_title)}</div>
                  <div class="card-blurb">${esc(zh ? info.shortTagZh : info.shortTagEn)}</div>
                  <div class="meta"><span class="badge">${sizeBadge(c.max_dim_cm, ctx.lang)}</span><span class="badge">❤️${c.hp} ⚔️${c.atk}</span></div>
                  ${cardCombatHintHtml(c, ctx.lang)}
                  <button class="card-info-btn" data-room-info-opp="${c.iid}">📖 ${zh ? "介绍" : "Info"}</button>
                </div>`;
            }).join("")}
          </div>

          <div style="font-size:13px;font-weight:800;color:var(--gold);margin-bottom:6px">
            2️⃣ ${zh ? `依次点击你的 4 张卡排出顺位（①②③ 首发 + ④ 替补防被 Ban！已选 ${myOrder4.length}/4）` : `Rank 4 of your cards (1st, 2nd, 3rd + 4th Backup in case banned! ${myOrder4.length}/4)`}
          </div>
          <div class="grid5" style="margin-bottom:14px">
            ${room.my_hand.map((c) => {
              const idx = myOrder4.indexOf(c.iid);
              const badgeTxt = idx === 3 ? (zh ? "替补" : "SUB") : `#${idx + 1}`;
              const info = describeArtifact(c, ctx.lang);
              return `
                <div class="card clickable tier-${esc(c.tier)} ${idx >= 0 ? "selected" : ""}" data-room-pick="${c.iid}">
                  ${idx >= 0 ? `<div class="order-tag">${badgeTxt}</div>` : ""}
                  <div style="display:flex;justify-content:space-between;margin-bottom:4px">
                    <span class="badge tier-${esc(c.tier)}">${esc(c.tier)}</span>
                    <span style="font-size:11px;color:var(--muted)">${esc(yearLabel(c.year_display, ctx.lang))}</span>
                  </div>
                  <img src="${esc(c.img_url)}" alt="${esc(c.short_title)}" style="height:110px" />
                  <div class="title" style="font-size:12px;min-height:30px">${esc(c.short_title)}</div>
                  <div class="card-blurb">${esc(zh ? info.shortTagZh : info.shortTagEn)}</div>
                  <div class="meta"><span class="badge">${sizeBadge(c.max_dim_cm, ctx.lang)}</span><span class="badge">❤️${c.hp} ⚔️${c.atk}</span></div>
                  ${cardCombatHintHtml(c, ctx.lang)}
                  <button class="card-info-btn" data-room-info-me="${c.iid}">📖 ${zh ? "介绍" : "Info"}</button>
                </div>`;
            }).join("")}
          </div>

          <div style="background:#0f1523;border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:14px">
            <div style="font-size:12px;font-weight:800;color:#93c5fd;margin-bottom:8px">
              3️⃣ ${zh ? "暗扣 1 枚馆长暗招（可选 · 猜中场次直接翻盘！）" : "Secret Curator Tactic (Optional)"}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
              ${TACTIC_CHOICES.map((tc) => `
                <button class="chip-btn ${myTacticId === tc.id ? "active" : ""}" data-rtac="${tc.id}">
                  ${tc.icon} ${esc(zh ? tc.zh : tc.en)}
                </button>`).join("")}
            </div>
            ${myTacticId ? `
              <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px">
                <span style="color:var(--muted)">${zh ? "埋伏在哪一场？" : "Deploy on:"}</span>
                ${[1, 2, 3].map((s) => `<button class="chip-btn ${myTacticSlot === s ? "active" : ""}" data-rslot="${s}">${zh ? `第 ${s} 场` : `Bout ${s}`}</button>`).join("")}
              </div>` : ""}
          </div>

          <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap">
            <button class="btn sec sm" id="btnRoomAuto">⚡ ${zh ? "一键推荐 Ban & 排阵" : "Quick Pick"}</button>
            <button class="btn" id="btnRoomSubmit" ${readyToSubmit ? "" : "disabled"} style="padding:10px 22px">
              🔒 ${zh ? "锁定暗牌方案并提交！" : "Lock In Mind-Game Lineup!"}
            </button>
          </div>
        `}
      </div>`;

    root.querySelector("#btnLeavePlan").onclick = () => {
      stopRoomPolling();
      activeRoom = null;
      renderRoomView(root, ctx, modeSwitcherHtml);
    };

    if (!room.my_submitted) {
      root.querySelectorAll("[data-room-info-opp]").forEach((b) => {
        b.onclick = (e) => {
          e.stopPropagation();
          const c = room.opp_hand.find((x) => x.iid === Number(b.dataset.roomInfoOpp));
          if (c) openArtifactDossierModal(c, ctx);
        };
      });
      root.querySelectorAll("[data-room-info-me]").forEach((b) => {
        b.onclick = (e) => {
          e.stopPropagation();
          const c = room.my_hand.find((x) => x.iid === Number(b.dataset.roomInfoMe));
          if (c) openArtifactDossierModal(c, ctx);
        };
      });
      root.querySelectorAll("[data-room-ban]").forEach((el) => {
        el.onclick = () => { myBanIid = Number(el.dataset.roomBan); renderRoomView(root, ctx, modeSwitcherHtml); };
      });
      root.querySelectorAll("[data-room-pick]").forEach((el) => {
        el.onclick = () => {
          const id = Number(el.dataset.roomPick);
          const pos = myOrder4.indexOf(id);
          if (pos >= 0) myOrder4.splice(pos, 1);
          else if (myOrder4.length < 4) myOrder4.push(id);
          renderRoomView(root, ctx, modeSwitcherHtml);
        };
      });
      root.querySelectorAll("[data-rtac]").forEach((b) => {
        b.onclick = () => { myTacticId = b.dataset.rtac; renderRoomView(root, ctx, modeSwitcherHtml); };
      });
      root.querySelectorAll("[data-rslot]").forEach((b) => {
        b.onclick = () => { myTacticSlot = Number(b.dataset.rslot); renderRoomView(root, ctx, modeSwitcherHtml); };
      });
      root.querySelector("#btnRoomAuto").onclick = () => {
        myBanIid = room.opp_hand[0]?.iid || null;
        myOrder4 = room.my_hand.slice(0, 4).map((c) => c.iid);
        renderRoomView(root, ctx, modeSwitcherHtml);
      };
      root.querySelector("#btnRoomSubmit").onclick = async () => {
        if (!readyToSubmit) return;
        busy = true;
        const res = await apiPost("/api/v1/room", {
          action: "submit",
          code: room.code,
          ban_iid: myBanIid,
          order_iids: myOrder4,
          tactic_id: myTacticId || null,
          tactic_slot: myTacticSlot,
        });
        busy = false;
        if (!res.ok) return ctx.toast(res.data.error || "Submit failed");
        activeRoom = res.data.room;
        if (res.data.profile) ctx.setProfile(res.data.profile);
        playJackpot(activeRoom.status === "RESOLVED");
        renderRoomView(root, ctx, modeSwitcherHtml);
      };
    } else {
      startAutoPoll(room.code);
    }
    return;
  }

  // 4. 公开处刑结算阶段（RESOLVED）
  const sr = room.studio_result;
  const r = room.result;
  const myBanHit = room.role === "host" ? r.host_ban_hit_top3 : r.guest_ban_hit_top3;
  const oppBanHit = room.role === "host" ? r.guest_ban_hit_top3 : r.host_ban_hit_top3;

  root.innerHTML = `
    ${modeSwitcherHtml}
    <div class="panel" style="border-color:${sr.match_win ? "var(--gold)" : "rgba(255,93,93,.6)"}">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px">
        <div>
          <h2 style="margin:0;color:${sr.match_win ? "#4ade80" : "#ff6b6b"}">
            ${sr.match_win ? (zh ? "🏆 约战胜利！公开处刑成功！" : "🏆 ROOM VICTORY!") : (zh ? "💀 惜败于心理博弈！" : "💀 OUTSMARTED!")}
            <span style="color:var(--gold);margin-left:8px">${sr.player_wins} — ${sr.bot_wins}</span>
          </h2>
          <div style="font-size:12px;color:var(--muted);margin-top:4px">
            ${zh ? `房间 #${esc(room.code)} · ${esc(room.host_name)} VS ${esc(room.guest_name)}` : `Room #${esc(room.code)} · ${esc(room.host_name)} vs ${esc(room.guest_name)}`}
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn" id="btnRoomNewRematch">⚡ ${zh ? "再开一间 6 位码房" : "New Room"}</button>
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <span class="badge" style="color:${myBanHit ? "#4ade80" : "var(--muted)"}">
          ${myBanHit ? (zh ? "🎯 你的 Ban 精准狙杀了对手首发主力！" : "🎯 Your Ban sniped opponent's starter!") : (zh ? "💨 你的 Ban 未命中对手首发前 3" : "💨 Your Ban missed top-3")}
        </span>
        <span class="badge" style="color:${oppBanHit ? "#fca5a5" : "#93c5fd"}">
          ${oppBanHit ? (zh ? "🔄 对手狙杀了你的主力，4 号替补紧急顶上！" : "🔄 Opponent sniped your starter — Backup #4 jumped in!") : (zh ? "🛡️ 你的首发 3 人完整躲过了对手 Ban！" : "🛡️ Your starters dodged opponent's Ban!")}
        </span>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;margin-bottom:14px">
        ${sr.rounds.map((rd) => `
          <div style="background:#0e1422;border:1px solid ${rd.sim.aWins ? "rgba(63,185,80,.55)" : "rgba(255,93,93,.55)"};border-radius:10px;padding:10px">
            <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px">
              <strong style="color:var(--gold)">${zh ? `第 ${rd.slot} 场` : `Bout ${rd.slot}`}${rd.points > 1 ? " · 🔥2分" : ""}</strong>
              <strong style="color:${rd.sim.aWins ? "#4ade80" : "#ff6b6b"}">${rd.sim.aWins ? (zh ? "✅ 你赢了" : "✅ WIN") : (zh ? "❌ 落败" : "❌ LOSS")}</strong>
            </div>
            <div style="font-size:12px;color:#fff"><strong>${zh ? "你" : "You"}:</strong> ${esc(rd.player.short_title.slice(0, 26))} (${rd.sim.hpA} HP)</div>
            <div style="font-size:12px;color:var(--muted);margin-top:3px"><strong>${zh ? "对手" : "Opp"}:</strong> ${esc(rd.bot.short_title.slice(0, 26))} (${rd.sim.hpB} HP)</div>
            ${boutCombatHintHtml(rd.sim, ctx.lang)}
            ${rd.sim.ankleBreaker ? `<div style="font-size:11px;color:var(--gold);margin-top:4px">🦶 ${zh ? "触发钻缝修脚暴击反杀！" : "Ankle-Breaker Upset!"}</div>` : ""}
          </div>`).join("")}
      </div>

      <div id="roomStudioMount"></div>
    </div>`;

  mountShareStudio(root.querySelector("#roomStudioMount"), sr, ctx);
  root.querySelector("#btnRoomNewRematch").onclick = () => {
    activeRoom = null;
    renderRoomView(root, ctx, modeSwitcherHtml);
  };
}
