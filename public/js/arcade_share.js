// V3.0 📸 游乐场高分战报 PNG 海报生成器 + 「不服来破纪录」踢馆挑战链接工具
// 纯 Canvas 720×960 高清渲染（零外部依赖 + 同源 /api/img/:iid 真实大都会文物图 + 午夜鎏金策展美学）
import { esc } from "./i18n.js";

const GAME_META = {
  suika: { icon: "🍉", zh: "大都会合成大西瓜", en: "Curio Suika", unitZh: "分", unitEn: "PTS", accent: "#f5c542", accent2: "#fb923c" },
  match: { icon: "🧺", zh: "奇珍大扫货 · 开心找不停", en: "Curio Match", unitZh: "分", unitEn: "PTS", accent: "#4ade80", accent2: "#f5c542" },
  rush: { icon: "🔫", zh: "奇珍突围 · 向末日开炮", en: "Curio Rush", unitZh: "分", unitEn: "PTS", accent: "#fb7185", accent2: "#38bdf8" },
  breaker: { icon: "🧱", zh: "奇珍破壁 · 弹球打砖块", en: "Curio Breaker", unitZh: "分", unitEn: "PTS", accent: "#38bdf8", accent2: "#f5c542" },
  tower: { icon: "📦", zh: "古董叠叠高", en: "Curio Tower", unitZh: "层", unitEn: "FLOORS", accent: "#38bdf8", accent2: "#818cf8" },
  survivors: { icon: "⚔️", zh: "博物馆午夜割草", en: "Museum Survivors", unitZh: "分", unitEn: "PTS", accent: "#fb923c", accent2: "#f43f5e" },
  peggle: { icon: "🎱", zh: "大都会物理弹珠台", en: "Curio Peggle", unitZh: "分", unitEn: "PTS", accent: "#c084fc", accent2: "#38bdf8" },
};

/**
 * 构建「不服来破纪录」踢馆短链（自动携带发起人昵称、目标分与拉新 ref 码）
 */
export function buildArcadeChallengeUrl(gameId, beatVal, profile) {
  const safeVal = Math.max(1, Math.floor(Number(beatVal) || 0));
  const fromName = (profile?.oopbuy?.name || profile?.short_tag || "Curator").trim().slice(0, 24);
  const url = new URL(`/arcade/${encodeURIComponent(gameId)}`, location.origin);
  if (safeVal > 0) url.searchParams.set("beat", String(safeVal));
  if (fromName) url.searchParams.set("from", fromName);
  if (profile?.ref_code) url.searchParams.set("ref", profile.ref_code);
  return url.toString();
}

function loadImg(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 2200);
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = src;
  });
}

async function copyStr(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/**
 * 在离屏 Canvas 上绘制 720×960 高清午夜鎏金战报海报
 */
async function renderArcadePosterDataUrl({ gameId, primaryValue, subLine, highlightTag, artifact, profile, zh, challengeUrl }) {
  const meta = GAME_META[gameId] || GAME_META.suika;
  const W = 720;
  const H = 960;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const c = cv.getContext("2d");

  // 1. 午夜大都会展厅深邃背景 + 顶部暖金射灯
  const bg = c.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#141d31");
  bg.addColorStop(0.5, "#0b101d");
  bg.addColorStop(1, "#070a12");
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);

  const spot = c.createRadialGradient(W / 2, 220, 20, W / 2, 260, 440);
  spot.addColorStop(0, "rgba(245, 197, 66, 0.24)");
  spot.addColorStop(0.5, "rgba(56, 189, 248, 0.08)");
  spot.addColorStop(1, "rgba(0, 0, 0, 0)");
  c.fillStyle = spot;
  c.fillRect(0, 0, W, H);

  // 2. 鎏金外框与四角落印
  c.strokeStyle = "rgba(245, 197, 66, 0.48)";
  c.lineWidth = 3;
  c.beginPath();
  c.roundRect(24, 24, W - 48, H - 48, 28);
  c.stroke();

  c.strokeStyle = "rgba(255, 255, 255, 0.08)";
  c.lineWidth = 1.5;
  c.beginPath();
  c.roundRect(36, 36, W - 72, H - 72, 22);
  c.stroke();

  // 3. 顶部眉标与游戏标题
  c.fillStyle = "rgba(245, 197, 66, 0.14)";
  c.strokeStyle = "rgba(245, 197, 66, 0.45)";
  c.lineWidth = 1.5;
  c.beginPath();
  c.roundRect(W / 2 - 165, 62, 330, 34, 17);
  c.fill();
  c.stroke();

  c.fillStyle = "#fde68a";
  c.font = "800 14px system-ui, sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("CURIO CLASH × OOPBUY · ARCADE RECORD", W / 2, 79);

  c.fillStyle = "#ffffff";
  c.font = "900 34px system-ui, sans-serif";
  c.fillText(`${meta.icon} ${zh ? meta.zh : meta.en}`, W / 2, 138);

  // 4. 真实大都会镇馆文物徽章（若传入文物）
  const artSrc = artifact?.img_url || (artifact?.iid ? `/api/img/${artifact.iid}` : "");
  const artImg = await loadImg(artSrc);
  const medalY = 278;
  c.save();
  const ringGrad = c.createLinearGradient(W / 2 - 96, medalY - 96, W / 2 + 96, medalY + 96);
  ringGrad.addColorStop(0, meta.accent);
  ringGrad.addColorStop(1, meta.accent2);
  c.shadowColor = meta.accent;
  c.shadowBlur = 28;
  c.fillStyle = "#101728";
  c.beginPath();
  c.arc(W / 2, medalY, 92, 0, Math.PI * 2);
  c.fill();
  c.lineWidth = 5;
  c.strokeStyle = ringGrad;
  c.stroke();
  c.shadowBlur = 0;

  if (artImg && artImg.naturalWidth > 0) {
    c.beginPath();
    c.arc(W / 2, medalY, 85, 0, Math.PI * 2);
    c.clip();
    const scale = Math.max(170 / artImg.naturalWidth, 170 / artImg.naturalHeight);
    const dw = artImg.naturalWidth * scale;
    const dh = artImg.naturalHeight * scale;
    c.drawImage(artImg, W / 2 - dw / 2, medalY - dh / 2, dw, dh);
  } else {
    c.font = "72px system-ui, sans-serif";
    c.fillText(meta.icon, W / 2, medalY + 4);
  }
  c.restore();

  if (artifact?.short_title) {
    c.fillStyle = "#94a3b8";
    c.font = "700 15px system-ui, sans-serif";
    const titleStr = String(artifact.short_title).slice(0, 40);
    c.fillText(`🏛️ ${titleStr}`, W / 2, 396);
  }

  // 5. 巨型鎏金核心成绩区
  c.save();
  const numGrad = c.createLinearGradient(0, 430, 0, 540);
  numGrad.addColorStop(0, "#fffbeb");
  numGrad.addColorStop(0.55, "#fde047");
  numGrad.addColorStop(1, "#f59e0b");
  c.fillStyle = numGrad;
  c.shadowColor = "rgba(245, 197, 66, 0.38)";
  c.shadowBlur = 22;
  c.font = "950 88px system-ui, sans-serif";
  c.fillText(Number(primaryValue || 0).toLocaleString(), W / 2, 488);
  c.restore();

  c.fillStyle = meta.accent;
  c.font = "900 22px system-ui, sans-serif";
  c.fillText(zh ? meta.unitZh : meta.unitEn, W / 2, 546);

  if (subLine) {
    c.fillStyle = "#e2e8f0";
    c.font = "700 20px system-ui, sans-serif";
    c.fillText(subLine, W / 2, 594);
  }

  if (highlightTag) {
    c.fillStyle = "rgba(74, 222, 128, 0.16)";
    c.strokeStyle = "rgba(74, 222, 128, 0.55)";
    c.lineWidth = 1.8;
    c.beginPath();
    c.roundRect(W / 2 - 210, 624, 420, 42, 21);
    c.fill();
    c.stroke();
    c.fillStyle = "#86efac";
    c.font = "900 18px system-ui, sans-serif";
    c.fillText(highlightTag, W / 2, 645);
  }

  // 6. 馆长信息 & 挑衅踢馆条
  const playerName = profile?.oopbuy?.name || profile?.short_tag || "Curator";
  c.fillStyle = "rgba(20, 28, 46, 0.9)";
  c.strokeStyle = "rgba(148, 163, 184, 0.25)";
  c.lineWidth = 1.5;
  c.beginPath();
  c.roundRect(68, 696, W - 136, 114, 18);
  c.fill();
  c.stroke();

  c.fillStyle = "#94a3b8";
  c.font = "700 15px system-ui, sans-serif";
  c.fillText(zh ? "纪录保持者 · CURATOR" : "RECORD HOLDER · CURATOR", W / 2, 728);

  c.fillStyle = "#ffffff";
  c.font = "900 26px system-ui, sans-serif";
  c.fillText(`${profile?.oopbuy?.bound ? "☁️ " : "🎭 "}${playerName}`, W / 2, 766);

  c.fillStyle = "#fde047";
  c.font = "800 15px system-ui, sans-serif";
  c.fillText(
    zh ? "⚔️ 不服来破我的纪录！打开下方短链免登录 1 秒踢馆" : "⚔️ Think you can beat this? Open the link below to challenge!",
    W / 2,
    794
  );

  // 7. 底部直达短链水印
  const shortDisplay = challengeUrl.replace(/^https?:\/\//, "").slice(0, 62);
  c.fillStyle = "#93c5fd";
  c.font = "700 15px ui-monospace, Menlo, monospace";
  c.fillText(shortDisplay, W / 2, 858);

  c.fillStyle = "#64748b";
  c.font = "600 13px system-ui, sans-serif";
  c.fillText(
    zh ? "非官方大都会馆藏衍生游戏 · 奇珍游乐场 7 合 1 · 免费赢木箱与 Oopbuy 好礼" : "Curio Clash Arcade 7-in-1 · Free to play · Zero login required",
    W / 2,
    894
  );

  return cv.toDataURL("image/png");
}

/**
 * 打开游乐场高清 PNG 战报弹窗 + 一键复制「破我纪录」踢馆链接 + 直达本游戏全服榜
 */
export async function openArcadePosterModal(ctx, { gameId, primaryValue, subLine = "", highlightTag = "", artifact = null }) {
  const zh = ctx.lang === "zh";
  const meta = GAME_META[gameId] || GAME_META.suika;
  const safeVal = Math.max(0, Math.floor(Number(primaryValue) || 0));
  const challengeUrl = buildArcadeChallengeUrl(gameId, Math.max(1, safeVal), ctx.profile);

  ctx.openModal(`
    <div style="text-align:center">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <h3 style="margin:0;color:var(--gold)">📸 ${zh ? `${meta.icon} ${meta.zh} · 高清战报与踢馆函` : `${meta.icon} ${meta.en} · Flex Poster`}</h3>
        <span class="badge" style="background:rgba(245,197,66,.18);color:var(--gold)">${safeVal.toLocaleString()} ${zh ? meta.unitZh : meta.unitEn}</span>
      </div>
      <div id="arcPosterHost" style="min-height:280px;display:flex;align-items:center;justify-content:center;background:#0a0f1c;border:1px solid #263452;border-radius:14px;padding:10px">
        <span style="color:var(--muted);font-size:13px">🎨 ${zh ? "正在渲染高清鎏金战报海报…" : "Rendering HD Poster…"}</span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        <a class="btn" id="btnArcDownloadPng" download="curio-${gameId}-${safeVal}.png" style="flex:1;text-decoration:none;text-align:center">⬇️ ${zh ? "保存高清 PNG 战报" : "Save HD PNG"}</a>
        <button class="btn blue" id="btnArcCopyBeat" style="flex:1">⚔️ ${zh ? "复制「破我纪录」踢馆链" : "Copy Challenge Link"}</button>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
        <button class="btn sec sm" id="btnArcPosterLb" style="flex:1">🏆 ${zh ? `查看「${meta.zh}」全服排行榜` : `View ${meta.en} Leaderboard`}</button>
      </div>
      <div style="margin-top:8px;font-size:11px;color:#93c5fd;word-break:break-all;background:#0c1322;padding:7px 10px;border-radius:8px;border:1px solid #1e2c48">
        ${esc(challengeUrl)}
      </div>
    </div>
  `, async (box) => {
    box.querySelector("#btnArcCopyBeat").onclick = async () => {
      const ok = await copyStr(challengeUrl);
      ctx.toast(
        ok
          ? (zh ? `⚔️ 踢馆挑战链已复制！发给好友来破你的 ${safeVal.toLocaleString()} ${meta.unitZh}纪录！` : `⚔️ Challenge link copied!`)
          : challengeUrl
      );
    };
    box.querySelector("#btnArcPosterLb").onclick = () => {
      ctx.closeModal();
      ctx.openLeaderboard(gameId);
    };

    const dataUrl = await renderArcadePosterDataUrl({
      gameId,
      primaryValue: safeVal,
      subLine,
      highlightTag,
      artifact,
      profile: ctx.profile,
      zh,
      challengeUrl,
    });
    const host = box.querySelector("#arcPosterHost");
    const dl = box.querySelector("#btnArcDownloadPng");
    if (host) {
      host.innerHTML = `<img src="${dataUrl}" alt="Arcade Record Poster" style="max-width:100%;max-height:420px;border-radius:10px;display:block;box-shadow:0 10px 28px rgba(0,0,0,.5)" />`;
    }
    if (dl) dl.href = dataUrl;
  });
}
