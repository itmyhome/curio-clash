// 战报梗图工作台：16:9 带 175cm 保安真实比例尺横卡（支持绘制金缮硬壳与唯一序列号）+ 4 款原创热敏纸事故小票 + /r/ 群聊攻守擂台链接生成
import { GEAR_LABELS, PERK_LABELS, R2_BASE, apiPost } from "./api.js";
import { L, esc, fmtCm, tOf, yearLabel } from "./i18n.js";

function wrapText(ctx, text, x, y, maxW, lineH, maxLines) {
  const words = String(text).match(/[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f]|[^\s\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f]+\s*|\s+/g) || [];
  const lines = [];
  let cur = "";
  for (const w of words) {
    const test = cur + w;
    if (ctx.measureText(test).width <= maxW) cur = test;
    else {
      if (cur) lines.push(cur.trimEnd());
      cur = w.trimStart();
      if (lines.length === maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur.trimEnd());
  if (lines.length === maxLines) {
    while (ctx.measureText(lines[maxLines - 1] + "...").width > maxW && lines[maxLines - 1].length > 3) {
      lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1);
    }
    if (words.join("").replace(/\s+/g, "") !== lines.join("").replace(/\s+/g, "")) {
      lines[maxLines - 1] = lines[maxLines - 1].replace(/\.*$/, "") + "...";
    }
  }
  lines.forEach((ln, i) => ctx.fillText(ln, x, y + i * lineH));
  return lines.length;
}

function drawGuardSilhouette(ctx, cx, baseY, h) {
  ctx.save();
  ctx.fillStyle = "#8ab4f8";
  const headR = h * 0.085;
  ctx.beginPath();
  ctx.arc(cx, baseY - h + headR * 1.1, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(cx - headR * 1.35, baseY - h + headR * 0.25, headR * 2.7, Math.max(2, h * 0.03));
  const torsoTop = baseY - h + headR * 2.2;
  const torsoH = h * 0.38;
  const torsoW = Math.max(6, h * 0.22);
  ctx.fillRect(cx - torsoW / 2, torsoTop, torsoW, torsoH);
  const legTop = torsoTop + torsoH;
  const legH = baseY - legTop;
  const legW = Math.max(2.5, torsoW * 0.36);
  ctx.fillRect(cx - torsoW * 0.44, legTop, legW, legH);
  ctx.fillRect(cx + torsoW * 0.44 - legW, legTop, legW, legH);
  ctx.restore();
}

function drawScaleBar(ctx, cardA, imA, cardB, imB, pWon, t, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = "#121722";
  ctx.strokeStyle = "#2b354b";
  ctx.lineWidth = 1.5;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);

  ctx.fillStyle = "#8b949e";
  ctx.font = "700 11px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(t.scaleBarTitle, x + w / 2, y + 17);

  const cmA = Math.max(1, Number(cardA.max_dim_cm) || 35);
  const cmB = Math.max(1, Number(cardB.max_dim_cm) || 35);
  const maxCm = Math.max(175, cmA, cmB);
  const baseY = y + h - 22;
  const pxPerCm = (h - 46) / maxCm;

  ctx.strokeStyle = "#313d56";
  ctx.beginPath();
  ctx.moveTo(x + 24, baseY);
  ctx.lineTo(x + w - 24, baseY);
  ctx.stroke();

  drawGuardSilhouette(ctx, x + w / 2, baseY, Math.max(14, 175 * pxPerCm));
  ctx.fillStyle = "#8ab4f8";
  ctx.font = "600 11px system-ui, sans-serif";
  ctx.fillText(t.guardLabel, x + w / 2, baseY + 14);

  const drawObj = (im, cm, won, cx, color) => {
    const ar = im && im.width && im.height ? im.width / im.height : 1;
    let rw = ar >= 1 ? cm * pxPerCm : cm * pxPerCm * ar;
    let rh = ar >= 1 ? rw / ar : cm * pxPerCm;
    const maxW = w * 0.28;
    if (rw > maxW) {
      const k = maxW / rw;
      rw *= k;
      rh *= k;
    }
    const dw = Math.max(6, rw), dh = Math.max(6, rh);
    ctx.fillStyle = won ? "rgba(245,197,66,0.22)" : "rgba(255,93,93,0.16)";
    ctx.strokeStyle = color;
    ctx.lineWidth = won ? 2.5 : 1.5;
    ctx.fillRect(cx - dw / 2, baseY - dh, dw, dh);
    ctx.strokeRect(cx - dw / 2, baseY - dh, dw, dh);
    if (dh < 14 && dw < 14) {
      ctx.fillStyle = color;
      ctx.font = "800 12px system-ui, sans-serif";
      ctx.fillText(`🔍 ↓ ${fmtCm(cm)}`, cx, baseY - dh - 8);
    }
    ctx.fillStyle = color;
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.fillText(fmtCm(cm), cx, baseY + 14);
  };
  drawObj(imA, cmA, pWon, x + w * 0.22, pWon ? "#f5c542" : "#ff6b6b");
  drawObj(imB, cmB, !pWon, x + w * 0.78, !pWon ? "#f5c542" : "#ff6b6b");
  ctx.restore();
}

const RECEIPT_THEMES = {
  default: { paper: "#f4efe4", ink: "#18181b", accent: "#b91c1c", hdrEn: "CURIO CLASH · AFTER-HOURS INCIDENT", hdrZh: "奇珍对撞 · 夜班事故赔偿单" },
  auction_return: { paper: "#f8f4e8", ink: "#1f2937", accent: "#92400e", hdrEn: "AUCTION HOUSE · UNSOLD RETURN SLIP", hdrZh: "拍卖行 · 流拍退货核销单" },
  evidence_tag: { paper: "#ede9d5", ink: "#111827", accent: "#991b1b", hdrEn: "EVIDENCE LOCKER · SEIZURE TAG #04", hdrZh: "证物室 · 地下黑拳扣押单" },
  flat_pack: { paper: "#eef2f8", ink: "#0f172a", accent: "#1d4ed8", hdrEn: "FLAT-PACK ARTIFACT ASSEMBLY FAILURE", hdrZh: "平板文物拼装失败说明书" },
};

function drawReceiptCanvas(r, skin, lang, refCode = "") {
  const t = tOf(lang);
  const th = RECEIPT_THEMES[skin] || RECEIPT_THEMES.default;
  const cv = document.createElement("canvas");
  cv.width = 660;
  cv.height = 1040;
  const ctx = cv.getContext("2d");

  ctx.fillStyle = "#11151f";
  ctx.fillRect(0, 0, cv.width, cv.height);

  const px = 34, py = 26, pw = cv.width - 68, ph = cv.height - 52;
  ctx.fillStyle = th.paper;
  ctx.beginPath();
  ctx.moveTo(px, py + 10);
  for (let x = px; x < px + pw; x += 14) { ctx.lineTo(x + 7, py); ctx.lineTo(Math.min(px + pw, x + 14), py + 10); }
  ctx.lineTo(px + pw, py + ph - 10);
  for (let x = px + pw; x > px; x -= 14) { ctx.lineTo(x - 7, py + ph); ctx.lineTo(Math.max(px, x - 14), py + ph - 10); }
  ctx.closePath();
  ctx.fill();

  const dash = (ly) => {
    ctx.save(); ctx.strokeStyle = "#8a8275"; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(px + 24, ly); ctx.lineTo(px + pw - 24, ly); ctx.stroke(); ctx.restore();
  };

  ctx.fillStyle = th.ink;
  ctx.textAlign = "center";
  ctx.font = "900 21px ui-monospace, Menlo, monospace";
  ctx.fillText(lang === "zh" ? th.hdrZh : th.hdrEn, cv.width / 2, py + 58);
  ctx.font = "700 13px ui-monospace, Menlo, monospace";
  ctx.fillStyle = th.accent;
  ctx.fillText(`${r.player_wins} - ${r.bot_wins} · ${r.match_win ? t.matchWon : t.matchLost}${r.challenge_outcome?.dethroned_now ? " · 👑 DETHRONED" : ""}`, cv.width / 2, py + 84);
  dash(py + 104);

  let y = py + 132;
  for (const rd of r.rounds) {
    const winSide = rd.sim.aWins ? t.you : t.bot;
    ctx.textAlign = "left"; ctx.fillStyle = th.ink; ctx.font = "800 14px ui-monospace, Menlo, monospace";
    const modName = rd.modifier ? ` [${L(rd.modifier, "name", lang)}]` : "";
    ctx.fillText(`${t.bout(rd.slot).toUpperCase()}${modName}`, px + 26, y);
    ctx.textAlign = "right"; ctx.fillStyle = rd.sim.aWins ? "#15803d" : th.accent;
    ctx.fillText(rd.sim.isMutualKO ? `${t.stampWinMutual}: ${winSide}` : `${t.stampWin}: ${winSide}`, px + pw - 26, y);
    y += 22;
    ctx.textAlign = "left"; ctx.fillStyle = "#27272a"; ctx.font = "600 13px system-ui, sans-serif";
    const slabTag = rd.player.slab ? ` [${rd.player.slab.serial}]` : "";
    wrapText(ctx, `${t.you}: ${rd.player.short_title}${slabTag} (${fmtCm(rd.player.max_dim_cm)}, ${rd.sim.hpA} HP)`, px + 26, y, pw - 52, 18, 2);
    y += 38;
    ctx.fillStyle = "#52525b";
    wrapText(ctx, `${t.bot}: ${rd.bot.short_title} (${fmtCm(rd.bot.max_dim_cm)}, ${rd.sim.hpB} HP)`, px + 26, y, pw - 52, 18, 2);
    y += 42;
    dash(y - 12);
    y += 14;
  }

  const bills = lang === "zh"
    ? [["清扫碎陶片与文物粉尘", "$0.00"], ["夜班保安心理疏导费", "$0.00"], ["策展人精神损失费", "无价"]]
    : [["Sweeping shattered pottery dust", "$0.00"], ["Night guard emotional support", "$0.00"], ["Curator emotional damage", "PRICELESS"]];
  for (const [lbl, price] of bills) {
    ctx.font = "700 14px ui-monospace, Menlo, monospace";
    ctx.textAlign = "left"; ctx.fillStyle = th.ink; ctx.fillText(lbl, px + 26, y);
    ctx.textAlign = "right"; ctx.fillStyle = price !== "$0.00" ? th.accent : th.ink; ctx.fillText(price, px + pw - 26, y);
    y += 26;
  }
  dash(y - 4); y += 28;
  ctx.font = "900 17px ui-monospace, Menlo, monospace";
  ctx.textAlign = "left"; ctx.fillStyle = th.ink; ctx.fillText(lang === "zh" ? "博物馆保险自付额" : "INSURANCE DEDUCTIBLE", px + 26, y);
  ctx.textAlign = "right"; ctx.fillText("$0.00", px + pw - 26, y);

  const hi = r.rounds[r.highlight_slot - 1];
  ctx.textAlign = "center"; ctx.fillStyle = "#52525b"; ctx.font = "11px system-ui, sans-serif";
  wrapText(ctx, `#${hi.player.object_id}: ${hi.player.credit_line} · #${hi.bot.object_id}: ${hi.bot.credit_line}`, cv.width / 2, y + 36, pw - 48, 15, 3);
  wrapText(ctx, t.shareDisclaimer, cv.width / 2, py + ph - 62, pw - 48, 14, 2);
  ctx.fillStyle = th.ink; ctx.font = "900 15px ui-monospace, Menlo, monospace";
  const playUrl = refCode ? `${location.host}/?ref=${refCode}` : location.host;
  ctx.fillText(t.sharePlay(playUrl), cv.width / 2, py + ph - 22);
  return cv;
}

export function mountShareStudio(container, result, ctxApp) {
  let mode = "card";
  let stamp = "default";
  let receiptSkin = "default";
  let blob = null;
  let objUrl = null;
  let arenaUrl = "";
  let renderSeq = 0;

  const isStampUnlocked = () => Boolean(ctxApp.profile?.entitlements?.stamps_unlocked);
  const ownedSkins = () => ctxApp.profile?.entitlements?.receipt_skins || ["default"];

  async function renderCanvas() {
    const seq = ++renderSeq;
    const lang = ctxApp.lang;
    const t = tOf(lang);
    const hi = result.rounds[result.highlight_slot - 1];
    const pWon = hi.sim.aWins;
    let cv;

    const refCode = ctxApp.profile?.ref_code || "";
    const playUrl = refCode ? `${location.host}/?ref=${refCode}` : location.host;

    if (mode === "receipt") {
      cv = drawReceiptCanvas(result, receiptSkin, lang, refCode);
    } else {
      const loadSafe = (url) => new Promise((res) => {
        const im = new Image(); im.crossOrigin = "anonymous";
        im.onload = () => res(im); im.onerror = () => res(null); im.src = url;
      });
      const canvasSrc = (card) => {
        const u = card.img_url || `${R2_BASE}/${card.iid}.webp`;
        // Met 官方源未带 ACAO 头，Canvas 导出走同源 /api/img/{iid} 代理避免 CORS 报错与空白框
        return u.startsWith("https://images.metmuseum.org/") ? `/api/img/${card.iid}` : u;
      };
      const [imA, imB] = await Promise.all([
        loadSafe(canvasSrc(hi.player)),
        loadSafe(canvasSrc(hi.bot)),
      ]);
      cv = document.createElement("canvas");
      cv.width = 1200; cv.height = 675;
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#0e1118"; ctx.fillRect(0, 0, 1200, 675);

      ctx.fillStyle = "#f5c542"; ctx.font = "800 22px system-ui, sans-serif"; ctx.textAlign = "center";
      wrapText(ctx, L(result, "flavor_copy", lang), 600, 38, 1100, 28, 2);

      const winnerCard = pWon ? hi.player : hi.bot;
      const loserCard = pWon ? hi.bot : hi.player;
      const isGiftShopSolo = winnerCard.tier === "N" && loserCard.iconic;
      const winBadge = result.challenge_outcome?.dethroned_now
        ? "👑 DETHRONED"
        : isGiftShopSolo ? t.stampGiftShopSolo : (hi.sim.isMutualKO ? t.stampWinMutual : t.stampWin);
      const loseStamp = stamp !== "default" ? t.stamps[stamp] : (hi.sim.isMutualKO ? t.stampLoseMutual : t.stampLose);

      const drawFighter = (im, card, won, x, y, w, h) => {
        ctx.save();
        ctx.fillStyle = "#161b26";
        ctx.strokeStyle = card.slab ? "#f5c542" : (won ? "#f5c542" : "#3a252a");
        ctx.lineWidth = card.slab ? 5 : (won ? 4 : 2);
        ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);

        // 若已装壳，在画框顶绘制 CURATOR GRADE 10 全服唯一序列号与击杀数
        if (card.slab) {
          ctx.fillStyle = "#0d111a";
          ctx.fillRect(x + 4, y + 4, w - 8, 24);
          ctx.fillStyle = "#f5c542";
          ctx.font = "800 12px ui-monospace, Menlo, monospace";
          ctx.textAlign = "left";
          ctx.fillText(`GRADE 10 · ${card.slab.label || "MENACE"}`, x + 12, y + 20);
          ctx.textAlign = "right";
          ctx.fillText(`${card.slab.serial} · 💀${card.slab.kills || 0}`, x + w - 12, y + 20);
        }

        ctx.save();
        if (!won) {
          ctx.globalAlpha = 0.52;
          ctx.translate(x + w / 2, y + h / 2); ctx.rotate(-0.035); ctx.translate(-(x + w / 2), -(y + h / 2));
        }
        if (im) {
          const topPad = card.slab ? 32 : 14;
          const s = Math.min((w - 28) / im.width, (h - topPad - 14) / im.height);
          ctx.drawImage(im, x + (w - im.width * s) / 2, y + topPad + (h - topPad - 14 - im.height * s) / 2, im.width * s, im.height * s);
        }
        ctx.restore();

        if (won) {
          const bw = Math.min(w - 24, Math.max(170, winBadge.length * 12 + 34));
          ctx.fillStyle = "#f5c542"; ctx.fillRect(x + 12, y - 15, bw, 30);
          ctx.fillStyle = "#111"; ctx.font = "900 14px system-ui, sans-serif"; ctx.textAlign = "center";
          ctx.fillText(winBadge, x + 12 + bw / 2, y + 5);
        } else {
          ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(-0.18);
          const sw = Math.min(w - 24, Math.max(220, loseStamp.length * 16 + 44));
          ctx.strokeStyle = "#ff4d4d"; ctx.lineWidth = 4; ctx.strokeRect(-sw / 2, -24, sw, 48);
          ctx.fillStyle = "rgba(18,10,12,0.86)"; ctx.fillRect(-sw / 2 + 2, -22, sw - 4, 44);
          ctx.fillStyle = "#ff5d5d"; ctx.font = "900 22px system-ui, sans-serif"; ctx.textAlign = "center";
          ctx.fillText(loseStamp, 0, 8); ctx.restore();
        }
        ctx.restore();

        ctx.fillStyle = "#eef2f7"; ctx.font = "700 16px system-ui, sans-serif"; ctx.textAlign = "center";
        wrapText(ctx, card.short_title, x + w / 2, y + h + 24, w, 20, 2);
        const wHp = hi.sim.aWins ? hi.sim.hpA : hi.sim.hpB;
        const hpTag = won ? `${wHp} HP` : `${hi.sim.aWins ? hi.sim.hpB : hi.sim.hpA} HP`;
        ctx.fillStyle = "#8ab4f8"; ctx.font = "600 14px system-ui, sans-serif";
        ctx.fillText(`${fmtCm(card.max_dim_cm)} · ${yearLabel(card.year_display, lang)} · ${hpTag}`, x + w / 2, y + h + 66);
        ctx.fillStyle = "#8b949e"; ctx.font = "11px system-ui, sans-serif";
        wrapText(ctx, `#${card.object_id}: ${card.credit_line}`, x + w / 2, y + h + 86, w, 14, 2);
      };

      drawFighter(imA, hi.player, pWon, 48, 86, 485, 290);
      drawFighter(imB, hi.bot, !pWon, 667, 86, 485, 290);
      ctx.fillStyle = "#f5c542"; ctx.font = "900 34px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText("VS", 600, 240);
      drawScaleBar(ctx, hi.player, imA, hi.bot, imB, pWon, t, 48, 492, 1104, 112);

      if (stamp !== "default" && !isStampUnlocked()) {
        ctx.save(); ctx.translate(600, 338); ctx.rotate(-0.22);
        ctx.fillStyle = "rgba(245,197,66,0.18)"; ctx.font = "900 40px system-ui, sans-serif"; ctx.textAlign = "center";
        ctx.fillText(lang === "zh" ? "预览 · 拉新1人或商店解锁" : "PREVIEW · INVITE 1 OR UNLOCK", 0, 14);
        ctx.restore();
      }
      ctx.fillStyle = "#8b949e"; ctx.font = "12px system-ui, sans-serif"; ctx.textAlign = "center";
      ctx.fillText(t.shareDisclaimer, 600, 628);
      ctx.fillStyle = "#f5c542"; ctx.font = "800 17px system-ui, sans-serif";
      ctx.fillText(t.sharePlay(playUrl), 600, 656);
    }

    cv.toBlob((b) => {
      if (seq !== renderSeq || !b) return;
      blob = b;
      if (objUrl) URL.revokeObjectURL(objUrl);
      objUrl = URL.createObjectURL(b);
      const img = container.querySelector("#v1SharePreview");
      if (img) img.src = objUrl;
    }, "image/png");
  }

  function renderUI() {
    const lang = ctxApp.lang;
    const t = tOf(lang);
    const unlocked = isStampUnlocked();
    const skins = ownedSkins();
    const lockedPreview = (mode === "card" && stamp !== "default" && !unlocked) || (mode === "receipt" && !skins.includes(receiptSkin));

    container.innerHTML = `
      <div class="studio">
        <div class="studio-bar">
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button class="chip-btn ${mode === "card" ? "active" : ""}" data-m="card">${lang === "zh" ? "🖼️ 16:9 比例尺横卡" : "🖼️ 16:9 Scale Card"}</button>
            <button class="chip-btn ${mode === "receipt" ? "active" : ""}" data-m="receipt">${lang === "zh" ? "🧾 博物馆事故小票" : "🧾 Incident Receipt"}</button>
          </div>
          ${mode === "card" ? `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            ${["default", "skill", "giftshop", "emotional"].map((k) => {
              const lk = k !== "default" && !unlocked;
              return `<button class="chip-btn ${lk ? "locked" : ""} ${stamp === k ? "active" : ""}" data-st="${k}">${lk ? "🔒 " : ""}${esc(t.stamps[k])}</button>`;
            }).join("")}
          </div>` : `<div style="display:flex;gap:6px;flex-wrap:wrap">
            ${["default", "auction_return", "evidence_tag", "flat_pack"].map((sk) => {
              const lk = !skins.includes(sk);
              return `<button class="chip-btn ${lk ? "locked" : ""} ${receiptSkin === sk ? "active" : ""}" data-sk="${sk}">${lk ? "🔒 " : ""}${esc(t.receiptSkins[sk])}</button>`;
            }).join("")}
          </div>`}
        </div>
        ${lockedPreview ? `<div class="unlock-banner">
          ${lang === "zh"
            ? "🔒 正在预览锁定红章/小票皮肤：<strong>发群聊擂台链拉 1 位新好友踢馆免费永久解锁</strong>，或到夜班商店 \$1.99（Mock）0.1秒去水印！"
            : "🔒 Locked Roast Stamp / Receipt Skin preview — <strong>invite 1 friend to challenge your link to unlock free</strong>, or instant-unlock in Vault Shop!"}
          <button class="btn sm" id="goShopStampBtn" style="margin-left:8px">${lang === "zh" ? "⚡ 马上解锁" : "⚡ Unlock Now"}</button>
        </div>` : ""}
        <div class="preview-wrap"><img id="v1SharePreview" alt="Battle Report Preview" /></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button class="btn blue" id="btnCpPng">${lang === "zh" ? "📋 复制发 Discord (PNG)" : "📋 Copy PNG for Discord"}</button>
          <button class="btn" id="btnGenArena">${lang === "zh" ? "⚔️ 生成群聊攻守擂台链接 (/r/)" : "⚔️ Create Chat Arena Link (/r/)"}</button>
          <button class="btn sec" id="btnDlPng">${lang === "zh" ? "📥 保存战报 PNG" : "📥 Save PNG"}</button>
        </div>
        ${arenaUrl ? `<div style="margin-top:10px;background:#0d121c;border:1px solid var(--gold);border-radius:8px;padding:10px;font-size:12px">
          <strong style="color:var(--gold)">${lang === "zh" ? "🔥 群聊攻守擂台已就绪！甩到 Discord/微信群看谁能撞翻你的展柜：" : "🔥 Chat Arena Ready! Drop this link in Discord — see who can dethrone your showcase:"}</strong>
          <div style="display:flex;gap:8px;margin-top:6px">
            <input class="input" readonly value="${esc(arenaUrl)}" id="arenaUrlInput" />
            <button class="btn sm" id="btnCopyArena">${lang === "zh" ? "复制链接" : "Copy"}</button>
          </div>
        </div>` : ""}
      </div>`;

    container.querySelectorAll("[data-m]").forEach((b) => b.onclick = () => { mode = b.dataset.m; renderUI(); });
    container.querySelectorAll("[data-st]").forEach((b) => b.onclick = () => { stamp = b.dataset.st; renderUI(); });
    container.querySelectorAll("[data-sk]").forEach((b) => b.onclick = () => { receiptSkin = b.dataset.sk; renderUI(); });
    const goShop = container.querySelector("#goShopStampBtn");
    if (goShop) goShop.onclick = () => ctxApp.navigate("shop");

    container.querySelector("#btnGenArena").onclick = async () => {
      const btn = container.querySelector("#btnGenArena");
      btn.disabled = true;
      const res = await apiPost("/api/v1/share-create", { share_token: result.share_token });
      btn.disabled = false;
      if (!res.ok) return ctxApp.toast(res.data.error || "Failed");
      arenaUrl = res.data.url;
      try { await navigator.clipboard.writeText(arenaUrl); } catch {}
      ctxApp.toast(lang === "zh" ? "🔥 攻守擂台链接已生成并复制！群友点开 3 秒踢馆" : "🔥 Arena link created & copied!");
      renderUI();
    };
    const cpArena = container.querySelector("#btnCopyArena");
    if (cpArena) cpArena.onclick = async () => {
      try { await navigator.clipboard.writeText(arenaUrl); } catch {}
      ctxApp.toast(lang === "zh" ? "已复制擂台链接！" : "Arena link copied!");
    };
    container.querySelector("#btnDlPng").onclick = () => {
      if (!blob) return;
      const u = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = u;
      a.download = mode === "receipt" ? `curio-clash-receipt.png` : `curio-clash-scale.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 2000);
      ctxApp.toast(lang === "zh" ? "已保存高清战报 PNG！" : "Saved PNG!");
    };
    container.querySelector("#btnCpPng").onclick = async () => {
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        ctxApp.toast(lang === "zh" ? "✅ 已复制高清战报 PNG！直接 Ctrl+V 粘贴到 Discord 晒图" : "✅ HD PNG copied! Paste directly into Discord (Ctrl+V)");
      } catch {
        ctxApp.toast(lang === "zh" ? "浏览器禁止直接复制，请点保存 PNG 后上传" : "Copy blocked — click Save PNG instead");
      }
    };
    renderCanvas();
  }

  renderUI();
}

const PULL_TIER_ORDER = { N: 0, R: 1, SR: 2, SSR: 3, UR: 4 };
const PULL_TIER_COLORS = {
  UR: { border: "#f5c542", glow: "rgba(245,197,66,0.28)", pillBg: "#5b4209", pillFg: "#fef08a", labelEn: "LEGENDARY UR UNBOXED!", labelZh: "🌟 传说降临 · 开出 UR 镇馆重器！" },
  SSR: { border: "#fb923c", glow: "rgba(251,146,60,0.26)", pillBg: "#5a290c", pillFg: "#fed7aa", labelEn: "EPIC SSR TREASURE PULLED!", labelZh: "🔥 史诗红光 · 开出 SSR 稀世珍宝！" },
  SR: { border: "#c084fc", glow: "rgba(192,132,252,0.22)", pillBg: "#3b1d5e", pillFg: "#e9d5ff", labelEn: "RARE SR ARTIFACT HAUL!", labelZh: "✨ 博物馆夜班开箱战利品！" },
  R: { border: "#60a5fa", glow: "rgba(96,165,250,0.20)", pillBg: "#173054", pillFg: "#bfdbfe", labelEn: "MUSEUM CRATE HAUL!", labelZh: "🏛️ 博物馆夜班开箱战利品！" },
  N: { border: "#94a3b8", glow: "rgba(148,163,184,0.16)", pillBg: "#252f42", pillFg: "#e2e8f0", labelEn: "MUSEUM CRATE HAUL!", labelZh: "🏛️ 博物馆夜班开箱战利品！" },
};

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * 打开「开箱欧气 / UR 晒图 PNG 弹窗」（1200×675 高清横卡，支持一键复制 PNG 贴入 Discord 或下载保存）
 * @param {Array} cards 本箱抽出的 5 张藏品
 * @param {object} meta 开箱响应元数据（kind / got_ur / dust_gained）
 * @param {object} ctxApp 应用上下文（profile / lang / openModal / toast）
 */
export function openPullFlexModal(cards, meta, ctxApp) {
  if (!Array.isArray(cards) || !cards.length) return;
  const lang = ctxApp.lang;
  const zh = lang === "zh";
  const p = ctxApp.profile || {};
  const refCode = p.ref_code || "";
  const inviteUrl = `${location.origin}/${refCode ? `?ref=${encodeURIComponent(refCode)}` : ""}`;
  const playShort = refCode ? `${location.host}/?ref=${refCode}` : location.host;

  // 挑选本箱最高稀有度（同稀有度优先 Iconic、其次极端尺寸）作为左栏主秀卡
  const hero = [...cards].sort((a, b) => {
    const td = (PULL_TIER_ORDER[b.tier] || 0) - (PULL_TIER_ORDER[a.tier] || 0);
    if (td !== 0) return td;
    if (Boolean(b.iconic) !== Boolean(a.iconic)) return b.iconic ? 1 : -1;
    return (Number(b.max_dim_cm) || 0) - (Number(a.max_dim_cm) || 0);
  })[0];
  const theme = PULL_TIER_COLORS[hero.tier] || PULL_TIER_COLORS.SR;

  ctxApp.openModal(`
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
      <h3 style="margin:0;color:var(--gold)">📸 ${zh ? "开箱欧气晒图海报（Discord 专用 PNG）" : "Crate Pull Flex Poster (Discord PNG)"}</h3>
      <span class="badge tier-${hero.tier}">${hero.iconic ? "⭐ ICONIC " : ""}${hero.tier}</span>
    </div>
    <p style="font-size:12px;color:var(--muted);margin:0 0 10px">
      ${zh
        ? "已自动印上真实文物高清图、五连战利品明细与你的专属拉新短链，点下方蓝色按钮可直接复制图片并 Ctrl+V 发到 Discord 晒欧气！"
        : "Auto-stamped with real museum artwork, your 5-card haul & personal invite link — click Copy PNG below and Ctrl+V straight into Discord!"}
    </p>
    <div class="preview-wrap" style="min-height:220px;display:flex;align-items:center;justify-content:center">
      <img id="pullFlexImg" alt="Crate Pull Flex Poster" style="width:100%;border-radius:10px;display:none" />
      <div id="pullFlexLoading" style="font-size:13px;color:var(--muted)">${zh ? "正在合成 1200×675 高清博物馆晒图…" : "Rendering 1200×675 HD Flex Poster…"}</div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
      <button class="btn blue" id="btnPullCopyPng" disabled>📋 ${zh ? "复制发 Discord (PNG)" : "Copy PNG for Discord"}</button>
      <button class="btn sec" id="btnPullSavePng" disabled>📥 ${zh ? "保存高清 PNG" : "Save HD PNG"}</button>
      <button class="btn sec" id="btnPullCopyRef">🔗 ${zh ? "复制拉新链接" : "Copy Invite Link"}</button>
    </div>
  `, (box) => {
    box.classList.add("modal-wide");
  });

  const loadSafe = (url) => new Promise((res) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = url;
  });
  const canvasSrc = (card) => {
    const u = card.img_url || `${R2_BASE}/${card.iid}.webp`;
    return u.startsWith("https://images.metmuseum.org/") ? `/api/img/${card.iid}` : u;
  };

  let flexBlob = null;

  (async () => {
    const heroImg = await loadSafe(canvasSrc(hero));
    const cv = document.createElement("canvas");
    cv.width = 1200;
    cv.height = 675;
    const ctx = cv.getContext("2d");

    // 1. 博物馆深邃暗金背景 + 稀有度光晕
    const bgGrad = ctx.createLinearGradient(0, 0, 0, 675);
    bgGrad.addColorStop(0, "#141c2f");
    bgGrad.addColorStop(1, "#090c14");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 1200, 675);

    const aura = ctx.createRadialGradient(295, 310, 30, 295, 310, 320);
    aura.addColorStop(0, theme.glow);
    aura.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, 720, 675);

    // 外金框
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 3;
    drawRoundRect(ctx, 18, 18, 1164, 639, 22);
    ctx.stroke();

    // 2. 顶部品牌栏
    drawRoundRect(ctx, 44, 38, 392, 34, 17);
    ctx.fillStyle = "#19233a";
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#fde68a";
    ctx.font = "800 14px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("CURIO CLASH × OOPBUY · CRATE UNBOXING", 240, 60);

    const curatorLabel = p.oopbuy?.bound ? `☁️ Oopbuy · ${p.oopbuy.name || "Curator"}` : `🎭 Curator #${p.short_tag || "NEW"}`;
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "700 15px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(`${curatorLabel}  ·  📚 ${p.owned_count || cards.length}/24,081`, 1154, 60);

    // 3. 左侧：主秀藏品高清展示框
    const hx = 44, hy = 88, hw = 496, hh = 506;
    drawRoundRect(ctx, hx, hy, hw, hh, 16);
    ctx.fillStyle = "#121826";
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 3;
    ctx.stroke();

    // 稀有度顶条
    drawRoundRect(ctx, hx + 16, hy + 16, 200, 30, 8);
    ctx.fillStyle = theme.pillBg;
    ctx.fill();
    ctx.fillStyle = theme.pillFg;
    ctx.font = "900 14px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${hero.iconic ? "⭐ ICONIC " : ""}${hero.tier} ARTIFACT`, hx + 116, hy + 36);

    if (hero.is_new) {
      drawRoundRect(ctx, hx + hw - 96, hy + 16, 80, 30, 8);
      ctx.fillStyle = "#22c55e";
      ctx.fill();
      ctx.fillStyle = "#052e16";
      ctx.font = "900 13px system-ui, sans-serif";
      ctx.fillText("NEW!", hx + hw - 56, hy + 36);
    }

    // 真实文物照片区域
    const ix = hx + 20, iy = hy + 56, iw = hw - 40, ih = 286;
    drawRoundRect(ctx, ix, iy, iw, ih, 12);
    ctx.fillStyle = "#090c14";
    ctx.fill();
    if (heroImg && heroImg.width && heroImg.height) {
      ctx.save();
      drawRoundRect(ctx, ix, iy, iw, ih, 12);
      ctx.clip();
      const s = Math.min((iw - 12) / heroImg.width, (ih - 12) / heroImg.height);
      const dw = heroImg.width * s;
      const dh = heroImg.height * s;
      ctx.drawImage(heroImg, ix + (iw - dw) / 2, iy + (ih - dh) / 2, dw, dh);
      ctx.restore();
    } else {
      ctx.fillStyle = "#64748b";
      ctx.font = "700 18px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("🏛️ MET MUSEUM ARCHIVE", ix + iw / 2, iy + ih / 2);
    }
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1;
    drawRoundRect(ctx, ix, iy, iw, ih, 12);
    ctx.stroke();

    // 主秀文物标题与属性
    ctx.fillStyle = "#f8fafc";
    ctx.font = "800 20px system-ui, sans-serif";
    ctx.textAlign = "center";
    wrapText(ctx, hero.short_title || hero.title || "Museum Artifact", hx + hw / 2, hy + 374, hw - 40, 24, 2);

    ctx.fillStyle = "#93c5fd";
    ctx.font = "700 14px system-ui, sans-serif";
    ctx.fillText(`${fmtCm(hero.max_dim_cm)} · ${yearLabel(hero.year_display, lang)}`, hx + hw / 2, hy + 428);

    // 三维属性条
    drawRoundRect(ctx, hx + 28, hy + 442, hw - 56, 36, 10);
    ctx.fillStyle = "#192236";
    ctx.fill();
    ctx.font = "800 14px ui-monospace, Menlo, monospace";
    ctx.fillStyle = "#4ade80";
    ctx.fillText(`HP ${hero.hp}`, hx + hw * 0.24, hy + 465);
    ctx.fillStyle = "#fb923c";
    ctx.fillText(`ATK ${hero.atk}`, hx + hw * 0.50, hy + 465);
    ctx.fillStyle = "#facc15";
    ctx.fillText(`CRIT ${hero.crit}%`, hx + hw * 0.76, hy + 465);

    ctx.fillStyle = "#64748b";
    ctx.font = "11px system-ui, sans-serif";
    wrapText(ctx, `#${hero.object_id || hero.iid}: ${hero.credit_line || "The Met Open Access (CC0)"}`, hx + hw / 2, hy + 495, hw - 36, 14, 1);

    // 4. 右侧：标题 + 5 连战利品明细 + 拉新 CTA
    const rx = 568, rw = 588;
    ctx.fillStyle = theme.border;
    ctx.font = "900 28px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(zh ? theme.labelZh : theme.labelEn, rx, 122);

    const crateTag = meta?.kind === "mahogany"
      ? (zh ? "💎 策展红木箱 (85% SSR / 15% UR)" : "💎 Mahogany Vault Crate (85% SSR / 15% UR)")
      : (zh ? "🔨 免费货运木箱 (0 氪每日领 6 箱)" : "🔨 Free Warehouse Crate (6 Free Daily · Zero P2W)");
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 15px system-ui, sans-serif";
    ctx.fillText(crateTag + (meta?.dust_gained ? `  ·  +${meta.dust_gained} ✨ Dust` : ""), rx, 152);

    // 5 张藏品明细列表
    let ly = 178;
    for (const c of cards.slice(0, 5)) {
      const ct = PULL_TIER_COLORS[c.tier] || PULL_TIER_COLORS.N;
      drawRoundRect(ctx, rx, ly, rw, 56, 11);
      ctx.fillStyle = c.iid === hero.iid ? "rgba(245,197,66,0.10)" : "#111726";
      ctx.fill();
      ctx.strokeStyle = c.iid === hero.iid ? theme.border : "#253048";
      ctx.lineWidth = c.iid === hero.iid ? 2 : 1;
      ctx.stroke();

      drawRoundRect(ctx, rx + 12, ly + 13, 62, 30, 7);
      ctx.fillStyle = ct.pillBg;
      ctx.fill();
      ctx.fillStyle = ct.pillFg;
      ctx.font = "900 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(c.tier, rx + 43, ly + 33);

      ctx.fillStyle = "#f1f5f9";
      ctx.font = "700 15px system-ui, sans-serif";
      ctx.textAlign = "left";
      const titleStr = String(c.short_title || c.title || "").slice(0, 34);
      ctx.fillText(titleStr, rx + 88, ly + 28);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.fillText(`${fmtCm(c.max_dim_cm)} · HP ${c.hp} · ATK ${c.atk} · CRIT ${c.crit}%`, rx + 88, ly + 46);

      ctx.textAlign = "right";
      ctx.fillStyle = c.is_new ? "#4ade80" : "#fde047";
      ctx.font = "800 13px system-ui, sans-serif";
      ctx.fillText(c.is_new ? "NEW" : `+${c.dust_gained || 0} ✨`, rx + rw - 16, ly + 33);

      ly += 66;
    }

    // 右下角拉新 CTA 卡片
    drawRoundRect(ctx, rx, 514, rw, 80, 14);
    ctx.fillStyle = "#162035";
    ctx.fill();
    ctx.strokeStyle = "rgba(245,197,66,0.55)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#fde68a";
    ctx.font = "800 16px system-ui, sans-serif";
    ctx.fillText(
      zh ? "🎁 免登录领 4 箱（20 件真实藏品）+ 7 日签到送红木箱！" : "🎁 Play Free (Zero Login) · 4 Starter Crates + 7-Day Check-In!",
      rx + 18,
      546
    );
    ctx.fillStyle = "#93c5fd";
    ctx.font = "700 15px ui-monospace, Menlo, monospace";
    ctx.fillText(`▶  ${playShort}`, rx + 18, 576);

    // 底部 Met 声明
    ctx.fillStyle = "#64748b";
    ctx.font = "11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Unofficial indie game using public-domain Open Access data from The Metropolitan Museum of Art (CC0).", 600, 636);

    cv.toBlob((b) => {
      if (!b) return;
      flexBlob = b;
      const url = URL.createObjectURL(b);
      const imgEl = document.getElementById("pullFlexImg");
      const loadEl = document.getElementById("pullFlexLoading");
      if (imgEl) {
        imgEl.src = url;
        imgEl.style.display = "block";
      }
      if (loadEl) loadEl.style.display = "none";
      const cpBtn = document.getElementById("btnPullCopyPng");
      const dlBtn = document.getElementById("btnPullSavePng");
      if (cpBtn) cpBtn.disabled = false;
      if (dlBtn) dlBtn.disabled = false;
    }, "image/png");
  })();

  const cpBtn = document.getElementById("btnPullCopyPng");
  if (cpBtn) {
    cpBtn.onclick = async () => {
      if (!flexBlob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": flexBlob })]);
        ctxApp.toast(zh ? "✅ 已复制高清晒图 PNG！直接 Ctrl+V 贴进 Discord 群里晒欧气" : "✅ HD Flex PNG copied! Paste straight into Discord (Ctrl+V)");
      } catch {
        ctxApp.toast(zh ? "浏览器禁止直接复制，请点「保存高清 PNG」" : "Copy blocked — click Save HD PNG instead");
      }
    };
  }
  const dlBtn = document.getElementById("btnPullSavePng");
  if (dlBtn) {
    dlBtn.onclick = () => {
      if (!flexBlob) return;
      const u = URL.createObjectURL(flexBlob);
      const a = document.createElement("a");
      a.href = u;
      a.download = `curio-clash-pull-${hero.tier.toLowerCase()}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 2000);
      ctxApp.toast(zh ? "📥 已保存高清欧气晒图 PNG！" : "📥 Saved HD Pull Flex PNG!");
    };
  }
  const refBtn = document.getElementById("btnPullCopyRef");
  if (refBtn) {
    refBtn.onclick = async () => {
      const sender = encodeURIComponent((profile.oopbuy?.name || profile.short_tag || "Curator").slice(0, 24));
      const cardShareUrl = `${location.origin}/c/${hero.iid}?from=${sender}${profile.ref_code ? `&ref=${encodeURIComponent(profile.ref_code)}` : ""}`;
      const shareTxt = zh
        ? `🏛️ 我刚在《奇珍对撞》开出了【${hero.tier}】${hero.short_title}！点开免登录免费撬 4 箱抽同款：${cardShareUrl}`
        : `🏛️ Just pulled [${hero.tier}] ${hero.short_title} in Curio Clash! Open 4 free crates (no login): ${cardShareUrl}`;
      try { await navigator.clipboard.writeText(shareTxt); } catch {}
      ctxApp.toast(zh ? "📋 带文物预览卡片的分享短链已复制！直接发给好友即可围观抽同款" : "📋 Artifact share link copied!");
    };
  }
}

/**
 * 打开「🔍 午夜鉴宝狂飙 · 连胜/翻车反差晒图 PNG 弹窗」（1200×675 高清横卡，直接 Ctrl+V 贴入 Discord）
 * @param {object} payload { revealed, streak, dustWon, lostDust, busted, cashedOut }
 * @param {object} ctxApp 应用上下文
 */
export function openBlitzFlexModal(payload, ctxApp) {
  if (!payload || !payload.revealed) return;
  const { revealed, streak = 0, dustWon = 0, lostDust = 0, busted = false } = payload;
  const lang = ctxApp.lang;
  const zh = lang === "zh";
  const p = ctxApp.profile || {};
  const refCode = p.ref_code || "";
  const inviteUrl = `${location.origin}/${refCode ? `?ref=${encodeURIComponent(refCode)}` : ""}`;
  const playShort = refCode ? `${location.host}/?ref=${refCode}` : location.host;
  const isSize = revealed.q_type === "size";

  ctxApp.openModal(`
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
      <h3 style="margin:0;color:var(--gold)">${zh ? (busted ? "午夜鉴宝 · 翻车名场面档案卡" : "午夜鉴宝 · 连胜档案战报卡") : (busted ? "Midnight Appraisal · Upset Poster" : "Midnight Appraisal · Streak Poster")}</h3>
      <span class="badge tier-${busted ? "SR" : "UR"}">${streak} ${zh ? "连胜" : "Streak"}</span>
    </div>
    <p style="font-size:12px;color:var(--muted);margin:0 0 10px">
      ${zh
        ? "已合成真实双文物对比高清海报，支持一键复制或保存，适配微信群、朋友圈、小红书与 X / Reddit 分享。"
        : "Rendered high-res real-artifact comparison poster — copy or download to share anywhere."}
    </p>
    <div class="preview-wrap" style="min-height:220px;display:flex;align-items:center;justify-content:center">
      <img id="blitzFlexImg" alt="Appraisal Poster" style="width:100%;border-radius:10px;display:none" />
      <div id="blitzFlexLoading" style="font-size:13px;color:var(--muted)">${zh ? "正在合成高清对比战报 PNG…" : "Rendering Appraisal Poster…"}</div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
      <button class="btn blue" id="btnBlitzCopyPng" disabled>${zh ? "复制高清图片 (PNG)" : "Copy PNG"}</button>
      <button class="btn sec" id="btnBlitzSavePng" disabled>${zh ? "保存高清 PNG" : "Save HD PNG"}</button>
      <button class="btn sec" id="btnBlitzCopyRef">${zh ? "复制挑战链接" : "Copy Share Link"}</button>
    </div>
  `, (box) => {
    box.classList.add("modal-wide");
  });

  const loadSafe = (url) => new Promise((res) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = url;
  });
  const canvasSrc = (card) => {
    const u = card.img_url || `${R2_BASE}/${card.iid}.webp`;
    return u.startsWith("https://images.metmuseum.org/") ? `/api/img/${card.iid}` : u;
  };

  let flexBlob = null;

  (async () => {
    const [imL, imR] = await Promise.all([
      loadSafe(canvasSrc(revealed.left)),
      loadSafe(canvasSrc(revealed.right)),
    ]);

    const cv = document.createElement("canvas");
    cv.width = 1200;
    cv.height = 675;
    const ctx = cv.getContext("2d");

    const accent = busted ? "#ff5d5d" : "#f5c542";
    const bgGrad = ctx.createLinearGradient(0, 0, 0, 675);
    bgGrad.addColorStop(0, busted ? "#1e1222" : "#141d31");
    bgGrad.addColorStop(1, "#090c14");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 1200, 675);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    drawRoundRect(ctx, 18, 18, 1164, 639, 22);
    ctx.stroke();

    // Top bar
    drawRoundRect(ctx, 44, 36, 420, 34, 17);
    ctx.fillStyle = "#182135";
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = busted ? "#fca5a5" : "#fde68a";
    ctx.font = "800 14px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("CURIO CLASH · MIDNIGHT APPRAISAL BLITZ", 254, 58);

    const curatorLabel = p.oopbuy?.bound ? `☁️ Oopbuy · ${p.oopbuy.name || "Curator"}` : `🎭 Curator #${p.short_tag || "NEW"}`;
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "700 15px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(curatorLabel, 1154, 58);

    // Headline
    ctx.textAlign = "center";
    ctx.fillStyle = accent;
    ctx.font = "900 32px system-ui, sans-serif";
    const headline = busted
      ? (zh
          ? `💥 ${streak} 连胜翻车现场！${lostDust ? `错失 ${lostDust} 金粉` : "当场看走眼"}`
          : `💥 BUSTED AT ${streak}-STREAK! ${lostDust ? `Lost ${lostDust} Dust` : "Fooled by Museum Scale!"}`)
      : (zh
          ? `🏆 午夜鉴宝 ${streak} 连胜！${dustWon ? `见好就收 +${dustWon} 金粉` : "一眼识真章"}`
          : `🏆 ${streak}-STREAK APPRAISAL MASTER! ${dustWon ? `Cashed Out +${dustWon} Dust` : ""}`);
    ctx.fillText(headline, 600, 114);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "700 17px system-ui, sans-serif";
    const diffLine = isSize
      ? (zh ? `📏 哪件真实文物更巨型？两者尺寸相差整整 ${revealed.diff_value} 倍！` : `📏 Which artifact is LARGER? Real-world size gap: ${revealed.diff_value}×!`)
      : (zh ? `⏳ 哪件真实文物更古老？两者年代相差整整 ${revealed.diff_value} 年！` : `⏳ Which artifact is OLDER? Historical age gap: ${revealed.diff_value} years!`);
    ctx.fillText(diffLine, 600, 146);

    const drawSide = (im, card, sideKey, x) => {
      const isWin = revealed.winner === sideKey;
      const isPicked = revealed.pick === sideKey;
      const y = 168, w = 516, h = 384;

      drawRoundRect(ctx, x, y, w, h, 16);
      ctx.fillStyle = "#121826";
      ctx.fill();
      ctx.strokeStyle = isWin ? "#3fb950" : (isPicked ? "#ff5d5d" : "#2c3750");
      ctx.lineWidth = isWin || isPicked ? 3.5 : 2;
      ctx.stroke();

      // Photo frame
      const ix = x + 18, iy = y + 48, iw = w - 36, ih = 224;
      drawRoundRect(ctx, ix, iy, iw, ih, 10);
      ctx.fillStyle = "#080b12";
      ctx.fill();
      if (im && im.width && im.height) {
        ctx.save();
        drawRoundRect(ctx, ix, iy, iw, ih, 10);
        ctx.clip();
        const s = Math.min((iw - 10) / im.width, (ih - 10) / im.height);
        ctx.drawImage(im, ix + (iw - im.width * s) / 2, iy + (ih - im.height * s) / 2, im.width * s, im.height * s);
        ctx.restore();
      } else {
        ctx.fillStyle = "#64748b";
        ctx.font = "700 16px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("🏛️ MET MUSEUM ARCHIVE", ix + iw / 2, iy + ih / 2);
      }

      // Top status badge
      const tagText = isWin
        ? (isSize ? (zh ? "✅ 真实更巨型" : "✅ ACTUALLY LARGER") : (zh ? "✅ 真实更古老" : "✅ ACTUALLY OLDER"))
        : (isPicked ? (zh ? "❌ 你选了这件" : "❌ YOUR PICK") : (zh ? "对比藏品" : "CONTENDER"));
      drawRoundRect(ctx, x + 18, y + 12, 186, 28, 7);
      ctx.fillStyle = isWin ? "#14532d" : (isPicked ? "#5b1922" : "#1e293b");
      ctx.fill();
      ctx.fillStyle = isWin ? "#86efac" : (isPicked ? "#fca5a5" : "#94a3b8");
      ctx.font = "900 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(tagText, x + 111, y + 31);

      // Big revealed metric
      ctx.textAlign = "center";
      ctx.fillStyle = isWin ? "#fde047" : "#93c5fd";
      ctx.font = "900 28px ui-monospace, Menlo, monospace";
      const valText = isSize ? fmtCm(card.max_dim_cm) : yearLabel(card.year_display, lang);
      ctx.fillText(valText, x + w / 2, y + 308);

      // Title
      ctx.fillStyle = "#f1f5f9";
      ctx.font = "700 16px system-ui, sans-serif";
      wrapText(ctx, card.short_title || "", x + w / 2, y + 338, w - 36, 20, 2);
    };

    drawSide(imL, revealed.left, "left", 44);
    drawSide(imR, revealed.right, "right", 640);

    // Center VS badge
    ctx.beginPath();
    ctx.arc(600, 336, 28, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.fillStyle = "#0b0e14";
    ctx.font = "900 22px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("VS", 600, 344);

    // Bottom CTA
    drawRoundRect(ctx, 44, 570, 1112, 62, 14);
    ctx.fillStyle = "#141d31";
    ctx.fill();
    ctx.strokeStyle = "rgba(245,197,66,0.5)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = "left";
    ctx.fillStyle = "#fde68a";
    ctx.font = "800 17px system-ui, sans-serif";
    ctx.fillText(
      zh ? "🔍 你能连猜对几件真文物？免登录即玩 + 每日免费 4 箱！" : "🔍 How long can YOUR streak last? Play free (zero login) + 4 starter crates!",
      68,
      607
    );
    ctx.textAlign = "right";
    ctx.fillStyle = "#93c5fd";
    ctx.font = "800 16px ui-monospace, Menlo, monospace";
    ctx.fillText(`▶  ${playShort}`, 1132, 607);

    cv.toBlob((b) => {
      if (!b) return;
      flexBlob = b;
      const url = URL.createObjectURL(b);
      const imgEl = document.getElementById("blitzFlexImg");
      const loadEl = document.getElementById("blitzFlexLoading");
      if (imgEl) { imgEl.src = url; imgEl.style.display = "block"; }
      if (loadEl) loadEl.style.display = "none";
      const cp = document.getElementById("btnBlitzCopyPng");
      const dl = document.getElementById("btnBlitzSavePng");
      if (cp) cp.disabled = false;
      if (dl) dl.disabled = false;
    }, "image/png");
  })();

  const cpBtn = document.getElementById("btnBlitzCopyPng");
  if (cpBtn) {
    cpBtn.onclick = async () => {
      if (!flexBlob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": flexBlob })]);
        ctxApp.toast(zh ? "✅ 已复制鉴宝晒图 PNG！直接 Ctrl+V 贴进 Discord 群里" : "✅ HD Appraisal PNG copied! Paste into Discord (Ctrl+V)");
      } catch {
        ctxApp.toast(zh ? "浏览器禁止直接复制，请点「保存高清 PNG」" : "Copy blocked — click Save HD PNG");
      }
    };
  }
  const dlBtn = document.getElementById("btnBlitzSavePng");
  if (dlBtn) {
    dlBtn.onclick = () => {
      if (!flexBlob) return;
      const u = URL.createObjectURL(flexBlob);
      const a = document.createElement("a");
      a.href = u;
      a.download = `curio-clash-blitz-${streak}streak.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 2000);
      ctxApp.toast(zh ? "📥 已保存高清鉴宝晒图 PNG！" : "📥 Saved HD Appraisal PNG!");
    };
  }
  const refBtn = document.getElementById("btnBlitzCopyRef");
  if (refBtn) {
    refBtn.onclick = async () => {
      try { await navigator.clipboard.writeText(inviteUrl); } catch {}
      ctxApp.toast(zh ? "📋 专属拉新链接已复制！" : "📋 Invite link copied!");
    };
  }
}

/**
 * V1.5 一键生成「PSA 权威鉴评封壳 + 3★精修配件 + 乾隆朱红藏家印」炫耀海报（1200×675 高清 PNG）
 */
export function openSlabFlexModal(card, slab = {}, prov = {}, ctxApp) {
  if (!card || !ctxApp) return;
  const lang = ctxApp.lang || "zh";
  const zh = lang === "zh";
  const profile = ctxApp.profile || {};
  const inviteUrl = `${location.origin}/?ref=${profile.ref_code || ""}`;
  const playShort = inviteUrl.replace(/^https?:\/\//, "");
  const star = Math.max(1, Math.min(3, Number(slab?.star) || 1));
  const seals = Array.isArray(prov?.seals) ? prov.seals.filter((s) => s && s.text) : [];
  let flexBlob = null;

  ctxApp.openModal(`
    <h3 style="margin:0 0 6px;color:var(--gold)">📸 ${zh ? "镇馆鉴评封壳 & 藏家印章炫耀海报 (PNG)" : "Curator Slab & Collector Seal Flex Poster (PNG)"}</h3>
    <div style="font-size:12px;color:var(--muted);margin-bottom:10px">
      ${zh
        ? "已将你的评级分、全服唯一流水号、精修星级词条、打包配件与朱红藏家印压入 1200×675 高清展柜图！"
        : "Your Grading Slab, Global Serial, 3★ Perk/Gear & Red Collector Seals rendered into a 1200×675 Discord poster!"}
    </div>
    <div class="preview-wrap" style="min-height:230px;display:flex;align-items:center;justify-content:center">
      <div id="slabFlexLoading" style="font-size:13px;color:var(--gold)">⏳ ${zh ? "正在压制亚克力评级封壳与藏家朱印…" : "Rendering Acrylic Slab & Collector Seals…"}</div>
      <img id="slabFlexImg" alt="Slab Flex Poster" style="display:none;max-height:390px" />
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
      <button class="btn" id="btnSlabCopyPng" disabled>📋 ${zh ? "一键复制图片（直接贴 Discord）" : "Copy PNG to Clipboard (Discord)"}</button>
      <button class="btn blue" id="btnSlabSavePng" disabled>📥 ${zh ? "保存高清 PNG" : "Save HD PNG"}</button>
      <button class="btn sec" id="btnSlabCopyRef">🔗 ${zh ? "复制拉新链接" : "Copy Invite Link"}</button>
    </div>
  `, (box) => {
    box.classList.add("modal-wide");
  });

  const loadSafe = (url) => new Promise((res) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = url;
  });

  (async () => {
    const cv = document.createElement("canvas");
    cv.width = 1200;
    cv.height = 675;
    const ctx = cv.getContext("2d");

    const im = (await loadSafe(card.img_url)) || (await loadSafe(`/api/img/${card.iid}`));

    // Background
    const bg = ctx.createLinearGradient(0, 0, 1200, 675);
    bg.addColorStop(0, "#070a12");
    bg.addColorStop(0.5, "#11192c");
    bg.addColorStop(1, "#090d18");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1200, 675);

    const isBlack = slab?.grade_tier === "black_label";
    const isScarred = slab?.grade_tier === "scarred";
    const borderCol = isBlack ? "#facc15" : isScarred ? "#f97316" : "#38bdf8";

    drawRoundRect(ctx, 20, 20, 1160, 635, 22);
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Left: Acrylic PSA Slab Case
    const sx = 54, sy = 44, sw = 430, sh = 512;
    drawRoundRect(ctx, sx, sy, sw, sh, 18);
    ctx.fillStyle = "#0e1525";
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 3.5;
    ctx.stroke();

    // PSA Header Label inside Slab
    drawRoundRect(ctx, sx + 16, sy + 14, sw - 32, 74, 10);
    ctx.fillStyle = isBlack ? "#05070c" : isScarred ? "#2b0c0c" : "#152036";
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#fde047";
    ctx.font = "900 14px ui-monospace, Menlo, monospace";
    ctx.fillText(`CURIO CLASH × OOPBUY · ${slab?.serial || "#UNSLABBED"}`, sx + 28, sy + 38);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 16px system-ui, sans-serif";
    ctx.fillText((card.short_title || "Artifact").slice(0, 26), sx + 28, sy + 62);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 12px ui-monospace, Menlo, monospace";
    ctx.fillText(`${card.tier} · ${fmtCm(card.max_dim_cm)} · ${yearLabel(card.year_display, lang)}`, sx + 28, sy + 80);

    // Big Grade Number Box on right of slab header
    drawRoundRect(ctx, sx + sw - 110, sy + 20, 86, 62, 8);
    ctx.fillStyle = borderCol;
    ctx.fill();
    ctx.textAlign = "center";
    ctx.fillStyle = "#05070c";
    ctx.font = "900 11px ui-monospace, Menlo, monospace";
    ctx.fillText(isBlack ? "BLACK" : isScarred ? "SCARRED" : "GRADE", sx + sw - 67, sy + 38);
    ctx.font = "900 28px ui-monospace, Menlo, monospace";
    ctx.fillText(slab?.grade || `${star}★`, sx + sw - 67, sy + 70);

    // Artifact Photo inside Slab
    const ix = sx + 22, iy = sy + 102, iw = sw - 44, ih = 326;
    drawRoundRect(ctx, ix, iy, iw, ih, 12);
    ctx.fillStyle = "#060911";
    ctx.fill();
    if (im && im.width && im.height) {
      ctx.save();
      drawRoundRect(ctx, ix, iy, iw, ih, 12);
      ctx.clip();
      const s = Math.min((iw - 16) / im.width, (ih - 16) / im.height);
      ctx.drawImage(im, ix + (iw - im.width * s) / 2, iy + (ih - im.height * s) / 2, im.width * s, im.height * s);
      ctx.restore();
    }

    // Draw Qianlong-style Red Vermilion Collector Seals on bottom-right of photo
    const sealList = seals.length
      ? seals.slice(-3)
      : [{ text: (profile.short_tag || "珍藏").replace("#", "") + "藏", style: "square_zhu" }];
    sealList.forEach((sl, idx) => {
      const rx = ix + iw - 56, ry = iy + ih - 56 - idx * 54;
      drawRoundRect(ctx, rx, ry, 46, 46, sl.style === "oval_gourd" ? 23 : 5);
      ctx.fillStyle = sl.style === "square_bai" || sl.style === "oval_gourd" ? "rgba(185,28,28,0.94)" : "rgba(254,242,242,0.95)";
      ctx.fill();
      ctx.strokeStyle = "#b91c1c";
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = sl.style === "square_bai" || sl.style === "oval_gourd" ? "#fef2f2" : "#b91c1c";
      ctx.font = "900 14px Georgia, serif";
      ctx.textAlign = "center";
      const chars = Array.from(String(sl.text || "珍藏")).slice(0, 4);
      ctx.fillText(chars.slice(0, 2).join(""), rx + 23, ry + 20);
      ctx.fillText(chars.slice(2, 4).join("") || "印", rx + 23, ry + 38);
    });

    // Bottom of Slab: Stars & Subgrades
    ctx.textAlign = "center";
    ctx.fillStyle = "#fde047";
    ctx.font = "900 18px system-ui, sans-serif";
    const sub = slab?.subgrades;
    const hasCombatStats = Number.isFinite(Number(card.hp)) && Number.isFinite(Number(card.atk));
    const subText = sub
      ? `CTR ${sub.centering} · CRN ${sub.corners} · EDG ${sub.edges} · SRF ${sub.surface}`
      : hasCombatStats
        ? `${"★".repeat(star)}${"☆".repeat(3 - star)} · HP ${card.hp} · ATK ${card.atk} · CRIT ${card.crit}%`
        : `${"★".repeat(star)}${"☆".repeat(3 - star)} · ${card.tier} · ${fmtCm(card.max_dim_cm)}`;
    ctx.fillText(subText, sx + sw / 2, sy + 462);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 13px ui-monospace, Menlo, monospace";
    ctx.fillText(`FOIL: ${(slab?.foil_name || "STANDARD ARCHIVE").toUpperCase()} · 💀 ${slab?.kills || 0} KILLS`, sx + sw / 2, sy + 490);

    // Right Column: Dossier & Enhancements Breakdown
    const rx = 522;
    ctx.textAlign = "left";
    ctx.fillStyle = "#fde047";
    ctx.font = "900 16px ui-monospace, Menlo, monospace";
    ctx.fillText(zh ? "🏛️ 大都会 × OOPBUY 镇馆精修与鉴评档案" : "🏛️ CURIO CLASH · MASTERPIECE & SLAB DOSSIER", rx, 76);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 32px system-ui, sans-serif";
    wrapText(ctx, card.short_title || "Museum Artifact", rx, 118, 620, 38, 2);

    const drawSpecCard = (y, title, val, subLine, col) => {
      drawRoundRect(ctx, rx, y, 620, 82, 12);
      ctx.fillStyle = "#121a2d";
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = col;
      ctx.font = "800 13px ui-monospace, Menlo, monospace";
      ctx.fillText(title, rx + 18, y + 25);
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 20px system-ui, sans-serif";
      ctx.fillText(val, rx + 18, y + 51);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 13px system-ui, sans-serif";
      ctx.fillText(subLine, rx + 18, y + 71);
    };

    const gradeHeadline = slab?.grade
      ? (zh ? (slab.grade_title_zh || `GRADE ${slab.grade}`) : (slab.grade_title || `GRADE ${slab.grade}`))
      : (zh ? "尚未封壳评级（可在工坊送检冲击黑标 10.0）" : "Raw Unslabbed Artifact");
    drawSpecCard(
      178,
      zh ? "01 / 权威封壳评级 & 3D 闪卡镀层" : "01 / AUTHORITY SLAB GRADE & 3D HOLO FOIL",
      `${gradeHeadline} · ${slab?.serial || "#RAW"}`,
      zh ? `闪膜工艺：${slab?.foil_name || "原厂素面"} · 铭牌：${slab?.label || "CURATOR CERTIFIED"}` : `Foil: ${slab?.foil_name || "Standard"} · Label: ${slab?.label || "CURATOR"}`,
      borderCol
    );

    const pLbl = slab?.perk && PERK_LABELS[slab.perk] ? PERK_LABELS[slab.perk] : null;
    const perkHeadline = pLbl
      ? `${pLbl.icon} ${zh ? pLbl.zh : pLbl.en}`
      : (zh ? "升至 2★ 解锁灵魂词条" : "Reach 2★ to unlock Perk");
    const statSubLine = hasCombatStats
      ? (zh ? `基础面板：❤️ HP ${card.hp} · ⚔️ ATK ${card.atk} · ⚡ CRIT ${card.crit}%（满星享 +12% HP / +2 ATK / +4% 暴击）` : `Base Stats: HP ${card.hp} · ATK ${card.atk} · CRIT ${card.crit}%`)
      : (zh ? `精修加成：${star === 3 ? "3★满星享 +12% 生命 / +2 攻击 / +4% 暴击 & 大师级灵魂词条" : star === 2 ? "2★精修享 +6% 生命 / +1 攻击 & 灵魂词条" : "1★ 出土原件（可在工坊升星精修）"}` : `Star Bonus: ${star}★ Master Restoration`);
    drawSpecCard(
      274,
      zh ? "02 / 镇馆精修星级 & 文物灵魂词条" : "02 / STAR RESTORATION & ARTIFACT PERK",
      `${"★".repeat(star)}${"☆".repeat(3 - star)} (${star}/3★) · ${perkHeadline}`,
      statSubLine,
      "#a855f7"
    );

    const gLbl = slab?.gear && GEAR_LABELS[slab.gear] ? GEAR_LABELS[slab.gear] : null;
    const gearHeadline = gLbl
      ? `${gLbl.icon} ${zh ? gLbl.zh : gLbl.en}`
      : (zh ? "📦 未挂载打包配件（可挂载气泡膜 / 特快贴 / 放大镜）" : "📦 No Packing Gear Equipped");
    drawSpecCard(
      370,
      zh ? "03 / OOPBUY 跨境打包战术配件" : "03 / OOPBUY PACKING TACTICAL GEAR",
      gearHeadline,
      zh ? `累计击破：💀 ${slab?.kills || 0} 胜 · 斩落名作：⭐ ${slab?.iconic_kills || 0} 件 · 最大反杀尺寸：${slab?.max_slain_cm || 0} cm` : `Kills: ${slab?.kills || 0} · Iconic Kills: ${slab?.iconic_kills || 0} · Max Slain: ${slab?.max_slain_cm || 0} cm`,
      "#38bdf8"
    );

    const sealNames = sealList.map((s) => `「${s.text}」`).join(" → ");
    drawSpecCard(
      466,
      zh ? "04 / 乾隆式流转藏家鉴藏朱印" : "04 / COLLECTOR PROVENANCE VERMILION SEALS",
      `${zh ? `已盖 ${sealList.length} 枚朱红鉴藏印` : `${sealList.length} Collector Seal(s)`} · ${sealNames}`,
      zh ? `换卡或赠礼时印章随卡永久流转叠加 · 当前藏家：${profile.oopbuy?.name || profile.short_tag || "Curator"}` : `Seals stack permanently across trades · Curator: ${profile.oopbuy?.name || profile.short_tag || "Curator"}`,
      "#ef4444"
    );

    // Bottom CTA
    drawRoundRect(ctx, 54, 574, 1092, 58, 14);
    ctx.fillStyle = "#141d31";
    ctx.fill();
    ctx.strokeStyle = "rgba(245,197,66,0.5)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = "left";
    ctx.fillStyle = "#fde68a";
    ctx.font = "800 17px system-ui, sans-serif";
    ctx.fillText(
      zh ? "🎁 免登录领 4 个开荒箱（20 件真文物）+ 冲击黑标 10.0 评级闪卡！" : "🎁 Claim 4 free starter crates (20 real artifacts) & grade your Black Label 10.0 slab!",
      78,
      609
    );
    ctx.textAlign = "right";
    ctx.fillStyle = "#93c5fd";
    ctx.font = "800 16px ui-monospace, Menlo, monospace";
    ctx.fillText(`▶  ${playShort}`, 1122, 609);

    cv.toBlob((b) => {
      if (!b) return;
      flexBlob = b;
      const url = URL.createObjectURL(b);
      const imgEl = document.getElementById("slabFlexImg");
      const loadEl = document.getElementById("slabFlexLoading");
      if (imgEl) { imgEl.src = url; imgEl.style.display = "block"; }
      if (loadEl) loadEl.style.display = "none";
      const cp = document.getElementById("btnSlabCopyPng");
      const dl = document.getElementById("btnSlabSavePng");
      if (cp) cp.disabled = false;
      if (dl) dl.disabled = false;
    }, "image/png");
  })();

  const cpBtn = document.getElementById("btnSlabCopyPng");
  if (cpBtn) {
    cpBtn.onclick = async () => {
      if (!flexBlob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": flexBlob })]);
        ctxApp.toast(zh ? "✅ 已复制评级闪卡海报 PNG！直接 Ctrl+V 贴进 Discord" : "✅ Slab Poster PNG copied! Paste into Discord (Ctrl+V)");
      } catch {
        ctxApp.toast(zh ? "浏览器禁止直接复制，请点「保存高清 PNG」" : "Copy blocked — click Save HD PNG");
      }
    };
  }
  const dlBtn = document.getElementById("btnSlabSavePng");
  if (dlBtn) {
    dlBtn.onclick = () => {
      if (!flexBlob) return;
      const u = URL.createObjectURL(flexBlob);
      const a = document.createElement("a");
      a.href = u;
      a.download = `curio-clash-slab-${card.iid}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 2000);
      ctxApp.toast(zh ? "📥 已保存高清评级闪卡海报 PNG！" : "📥 Saved HD Slab Poster PNG!");
    };
  }
  const refBtn = document.getElementById("btnSlabCopyRef");
  if (refBtn) {
    refBtn.onclick = async () => {
      const sender = encodeURIComponent((profile.oopbuy?.name || profile.short_tag || "Curator").slice(0, 24));
      const cardShareUrl = `${location.origin}/c/${card.iid}?from=${sender}${profile.ref_code ? `&ref=${encodeURIComponent(profile.ref_code)}` : ""}`;
      const shareTxt = zh
        ? `🏛️ 来看看我在《奇珍对撞》珍藏的【${card.tier}】${card.short_title}！点开免登录免费撬 4 箱抽同款：${cardShareUrl}`
        : `🏛️ Check out my [${card.tier}] ${card.short_title} in Curio Clash! Open 4 free crates: ${cardShareUrl}`;
      try { await navigator.clipboard.writeText(shareTxt); } catch {}
      ctxApp.toast(zh ? "📋 带文物预览图的单卡分享短链已复制！" : "📋 Artifact card share link copied!");
    };
  }
}


/**
 * 绘制极简确定性方阵防伪档案章（纯前端零外部库，用于 3:4 竖版战报右下角视觉锚点）
 */
function drawArchiveMatrixStamp(ctx, x, y, size, seedText) {
  const cells = 11;
  const cell = size / cells;
  ctx.fillStyle = "#f3ead8";
  drawRoundRect(ctx, x - 6, y - 6, size + 12, size + 12, 8);
  ctx.fill();

  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const drawFinder = (gx, gy) => {
    ctx.fillStyle = "#0b0e14";
    ctx.fillRect(x + gx * cell, y + gy * cell, cell * 3, cell * 3);
    ctx.fillStyle = "#f3ead8";
    ctx.fillRect(x + (gx + 0.65) * cell, y + (gy + 0.65) * cell, cell * 1.7, cell * 1.7);
    ctx.fillStyle = "#0b0e14";
    ctx.fillRect(x + (gx + 1.1) * cell, y + (gy + 1.1) * cell, cell * 0.8, cell * 0.8);
  };
  drawFinder(0, 0);
  drawFinder(cells - 3, 0);
  drawFinder(0, cells - 3);

  ctx.fillStyle = "#0b0e14";
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const inFinder = (r < 3 && c < 3) || (r < 3 && c >= cells - 3) || (r >= cells - 3 && c < 3);
      if (inFinder) continue;
      h = (Math.imul(h ^ (r * 31 + c * 17), 16777619) >>> 0);
      if ((h & 1) === 1) {
        ctx.fillRect(x + c * cell, y + r * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
  }
}

/**
 * 导出 V1.0 「世界巡展 World Tour」3:4 竖版暗黑博物馆档案战报（900×1200，适配微信/小红书/Reddit/X）
 */
export function openWorldTourPosterModal(run, lastPlay, ctxApp) {
  if (!run) return;
  const zh = ctxApp.lang === "zh";
  const p = ctxApp.profile || {};
  const hostShort = location.host;
  const shareUrl = `${location.origin}/?tab=balatro`;

  ctxApp.openModal(`
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
      <h3 style="margin:0;color:var(--gold)">${zh ? "世界巡展 · 3:4 竖版博物馆档案战报" : "World Tour · 3:4 Exhibition Archive Poster"}</h3>
      <span class="badge tier-UR">${zh ? `第 ${run.ante} 站 · ${(run.run_score || 0).toLocaleString()} 分` : `Tour ${run.ante} · ${(run.run_score || 0).toLocaleString()} pts`}</span>
    </div>
    <p style="font-size:12px;color:var(--muted);margin:0 0 10px">
      ${zh ? "已渲染 900×1200（3:4 竖版）暗黑博物馆档案图，适配小红书封面、微信群与海外社交平台。" : "Rendered 900×1200 (3:4 vertical) Dark Academia archive poster ready to save or share."}
    </p>
    <div class="preview-wrap" style="min-height:260px;display:flex;align-items:center;justify-content:center">
      <img id="tourPosterImg" alt="World Tour Poster" style="max-height:460px;width:auto;max-width:100%;border-radius:10px;display:none" />
      <div id="tourPosterLoading" style="font-size:13px;color:var(--muted)">${zh ? "正在合成 3:4 竖版档案战报…" : "Rendering 3:4 vertical poster…"}</div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
      <button class="btn" id="btnTourSavePng" disabled>${zh ? "保存 3:4 高清 PNG" : "Save 3:4 PNG"}</button>
      <button class="btn sec" id="btnTourCopyLink">${zh ? "复制巡展链接" : "Copy Tour Link"}</button>
    </div>
  `);

  const loadSafe = (url) => new Promise((res) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = url;
  });

  let posterBlob = null;
  (async () => {
    const showcaseCards = (run.hand_cards || []).slice(0, 4);
    const imgs = await Promise.all(showcaseCards.map((c) => loadSafe(`/api/img/${c.iid}`)));

    const cv = document.createElement("canvas");
    cv.width = 900;
    cv.height = 1200;
    const ctx = cv.getContext("2d");

    // 暗黑学院底色与复古双金线边框
    const bg = ctx.createLinearGradient(0, 0, 0, 1200);
    bg.addColorStop(0, "#141822");
    bg.addColorStop(1, "#090b10");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 900, 1200);

    ctx.strokeStyle = "rgba(201,162,75,0.65)";
    ctx.lineWidth = 3;
    drawRoundRect(ctx, 28, 28, 844, 1144, 22);
    ctx.stroke();

    ctx.fillStyle = "#c9a24b";
    ctx.font = "800 18px ui-monospace, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.fillText(
      run.is_daily ? `CURIO CLASH · DAILY EXHIBIT · ${run.daily_day}` : "CURIO CLASH · WORLD TOUR ARCHIVE",
      450,
      82
    );

    ctx.fillStyle = "#f3ead8";
    ctx.font = "900 46px Georgia, serif";
    ctx.fillText(zh ? "世界巡展策展报告" : "WORLD TOUR DOSSIER", 450, 144);

    // 核心分数羊皮纸铭牌
    drawRoundRect(ctx, 64, 178, 772, 162, 16);
    ctx.fillStyle = "#191c26";
    ctx.fill();
    ctx.strokeStyle = "#c9a24b";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#9aa4b4";
    ctx.font = "700 16px system-ui, sans-serif";
    ctx.fillText(zh ? "巡展累计总评分 · TOTAL APPRAISAL SCORE" : "TOTAL EXHIBITION SCORE", 450, 214);
    ctx.fillStyle = "#f3d27a";
    ctx.font = "900 64px Georgia, serif";
    ctx.fillText((run.run_score || 0).toLocaleString(), 450, 284);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "700 18px system-ui, sans-serif";
    const subMetric = lastPlay
      ? (zh ? `到达第 ${run.ante} 站 · 代表作牌型【${lastPlay.hand_name_zh}】(+${lastPlay.total_score.toLocaleString()})` : `Reached Tour ${run.ante} · Signature: ${lastPlay.hand_name_en} (+${lastPlay.total_score.toLocaleString()})`)
      : (zh ? `到达第 ${run.ante} 站 · 持有 ${(run.jokers || []).length} 枚策展圣物` : `Reached Tour ${run.ante} · ${(run.jokers || []).length} Curator's Relics`);
    ctx.fillText(subMetric, 450, 322);

    // 2×2 真实大都会参展文物陈列窗
    ctx.textAlign = "left";
    ctx.fillStyle = "#c9a24b";
    ctx.font = "800 16px system-ui, sans-serif";
    ctx.fillText(zh ? "本轮参展真实大都会文物（CC0 公版藏品）" : "FEATURED REAL MET MUSEUM ARTIFACTS (CC0)", 68, 386);

    const positions = [
      [64, 408], [462, 408],
      [64, 676], [462, 676],
    ];
    for (let i = 0; i < Math.min(4, showcaseCards.length); i++) {
      const c = showcaseCards[i];
      const [x, y] = positions[i];
      drawRoundRect(ctx, x, y, 374, 246, 14);
      ctx.fillStyle = "#111520";
      ctx.fill();
      ctx.strokeStyle = "rgba(201,162,75,0.38)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const im = imgs[i];
      if (im) {
        const boxW = 350, boxH = 166;
        const scale = Math.min(boxW / im.width, boxH / im.height);
        const dw = im.width * scale;
        const dh = im.height * scale;
        ctx.drawImage(im, x + 12 + (boxW - dw) / 2, y + 12 + (boxH - dh) / 2, dw, dh);
      }
      ctx.fillStyle = "#f3ead8";
      ctx.font = "800 16px system-ui, sans-serif";
      ctx.fillText(String(c.short_title || "").slice(0, 26), x + 14, y + 206);
      ctx.fillStyle = "#9aa4b4";
      ctx.font = "600 13px system-ui, sans-serif";
      ctx.fillText(`${fmtCm(c.max_dim_cm)} · ${c.year_display || ""} · ${c.tier}`, x + 14, y + 230);
    }

    // 底部极简档案栏 + 二维码方阵（无 Discord 文案）
    drawRoundRect(ctx, 64, 960, 772, 160, 16);
    ctx.fillStyle = "#131722";
    ctx.fill();
    ctx.strokeStyle = "rgba(201,162,75,0.45)";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#f3d27a";
    ctx.font = "900 22px system-ui, sans-serif";
    ctx.fillText(zh ? "0% 氪金 · 24,081 件真实大都会文物肉鸽" : "24,081 Real Met Artifacts · 0% Pay-to-Win", 90, 1012);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 17px system-ui, sans-serif";
    ctx.fillText(zh ? `策展人 ${p.short_tag || "#CURIO"} · 免登录网页直玩` : `Curator ${p.short_tag || "#CURIO"} · Play free in browser`, 90, 1048);
    ctx.fillStyle = "#93c5fd";
    ctx.font = "800 20px ui-monospace, Menlo, monospace";
    ctx.fillText(hostShort, 90, 1090);

    drawArchiveMatrixStamp(ctx, 712, 990, 96, `${shareUrl}|${run.run_score}`);

    ctx.textAlign = "center";
    ctx.fillStyle = "#64748b";
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillText("Unofficial indie game using public-domain Open Access data from The Met.", 450, 1152);

    cv.toBlob((blob) => {
      if (!blob) return;
      posterBlob = blob;
      const url = URL.createObjectURL(blob);
      const img = document.getElementById("tourPosterImg");
      const load = document.getElementById("tourPosterLoading");
      if (img) { img.src = url; img.style.display = "block"; }
      if (load) load.style.display = "none";
      const dl = document.getElementById("btnTourSavePng");
      if (dl) dl.disabled = false;
    }, "image/png");
  })();

  const dlBtn = document.getElementById("btnTourSavePng");
  if (dlBtn) {
    dlBtn.onclick = () => {
      if (!posterBlob) return;
      ctxApp.track?.("share_export", "world_tour", { ante: run.ante, score: run.run_score });
      const u = URL.createObjectURL(posterBlob);
      const a = document.createElement("a");
      a.href = u;
      a.download = `curio-clash-world-tour-${run.ante}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 2000);
      ctxApp.toast(zh ? "已保存 3:4 竖版巡展战报 PNG" : "Saved 3:4 World Tour Poster PNG");
    };
  }
  const cpBtn = document.getElementById("btnTourCopyLink");
  if (cpBtn) {
    cpBtn.onclick = async () => {
      ctxApp.track?.("share_export", "world_tour_link", { ante: run.ante });
      const txt = zh
        ? `我在《奇珍对撞》世界巡展打到了第 ${run.ante} 站（${(run.run_score || 0).toLocaleString()} 分）！免登录网页直玩：${shareUrl}`
        : `Reached Tour ${run.ante} (${(run.run_score || 0).toLocaleString()} pts) in Curio Clash — 24,000 real Met artifacts, 0% P2W: ${shareUrl}`;
      try { await navigator.clipboard.writeText(txt); } catch {}
      ctxApp.toast(zh ? "已复制巡展分享文案与链接" : "Copied World Tour share link");
    };
  }
}
