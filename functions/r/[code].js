// GET /r/[code] —— 群聊攻守擂台动态短链（真人浏览器 302 秒进踢馆；社交爬虫返回真图 OG 卡片，彻底解决 SVG 不渲染问题）
import { hydrateCards } from "../api/v1/_catalog.js";

const BOT_UA_RE = /(Discordbot|Twitterbot|TelegramBot|Slackbot|WhatsApp|facebookexternalhit|LinkedInBot|bingbot|Googlebot|MicroMessenger)/i;
const BROWSER_UA_RE = /Mozilla\/5\.0/i;

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export async function onRequestGet({ params, request, env }) {
  if (!env.DB) return new Response("Database not configured", { status: 500 });
  const code = String(params.code || "").trim().toUpperCase().slice(0, 12);
  const row = await env.DB.prepare(`SELECT * FROM shared_matches WHERE code = ?`).bind(code).first();
  const url = new URL(request.url);
  const origin = url.origin;

  if (!row) {
    return new Response(
      `<!doctype html><html lang="zh-CN"><body style="background:#0e1015;color:#eef2f7;font-family:system-ui;text-align:center;padding:60px">
        <h2>⚔️ 该攻守擂台链接已失效</h2>
        <p><a href="/" style="color:#f5c542;font-weight:800">免费撬 4 个博物馆木箱立刻开打 →</a></p>
      </body></html>`,
      { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  let p = {};
  try { p = JSON.parse(row.payload_json); } catch {}
  let recent = [];
  try { recent = JSON.parse(row.recent_log_json || "[]"); } catch {}

  const ref = (url.searchParams.get("ref") || p.ref_code || "").trim().slice(0, 24);
  const target = new URL("/", origin);
  target.searchParams.set("challenge", row.code);
  if (ref) target.searchParams.set("ref", ref);
  const playUrl = `${target.pathname}${target.search}`;

  const ua = request.headers.get("user-agent") || "";
  const isHumanBrowser = BROWSER_UA_RE.test(ua) && !BOT_UA_RE.test(ua) && url.searchParams.get("preview") !== "1";
  if (isHumanBrowser) {
    return new Response(null, {
      status: 302,
      headers: { Location: playUrl, "Cache-Control": "no-store" },
    });
  }

  const hi = p.hi || {};
  const map = await hydrateCards([hi.p, hi.b].filter(Boolean), env, request.url);
  const cardA = map.get(Number(hi.p));
  const cardB = map.get(Number(hi.b));

  const ogTitle = row.dethroned
    ? `👑 奇珍对撞 · ${row.owner_tag} 已被 ${row.dethroned_by} 踢馆掀翻！`
    : `⚔️ 奇珍对撞 · 向 ${row.owner_tag} 的馆藏擂台发起踢馆（已守擂 ${row.defended_wins} 胜）！`;
  const ogDesc = p.fl || "免登录 0 卡也能借用博物馆公开展柜 3 秒踢馆，赢了当场盖上 DETHRONED 印章！";
  // 使用 Discord / 微信 / X 均原生支持的光栅真图（真实文物图或 PNG 封面），绝不用 SVG 避免群聊卡片裂图
  const ogImg = cardA ? `${origin}/api/img/${cardA.iid}` : `${origin}/og-home.png?v=2`;

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(ogTitle)}</title>
  <meta property="og:title" content="${esc(ogTitle)}" />
  <meta property="og:description" content="${esc(ogDesc)}" />
  <meta property="og:image" content="${esc(ogImg)}" />
  <meta property="og:type" content="website" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:image" content="${esc(ogImg)}" />
  <meta http-equiv="refresh" content="0;url=${esc(playUrl)}" />
  <style>
    body{margin:0;background:#0c0f16;color:#eef2f7;font-family:system-ui,-apple-system,sans-serif;display:flex;justify-content:center;padding:24px 14px}
    .box{max-width:680px;width:100%;background:#151a25;border:1px solid #2b354b;border-radius:16px;padding:22px;text-align:center}
    .pill{display:inline-block;padding:5px 12px;border-radius:999px;font-size:12px;font-weight:800;background:${row.dethroned ? "#4c1a1a" : "#2c2411"};color:${row.dethroned ? "#ff8a8a" : "#f5c542"};border:1px solid ${row.dethroned ? "#ff5d5d" : "#f5c542"}}
    .pair{display:grid;grid-template-columns:1fr auto 1fr;gap:12px;align-items:center;margin:18px 0}
    .f{background:#10141d;border:1px solid #263044;border-radius:10px;padding:10px}
    .f img{width:100%;height:170px;object-fit:contain;background:#080a0f;border-radius:6px}
    .cta{display:inline-block;background:#f5c542;color:#111;font-weight:900;font-size:16px;padding:14px 26px;border-radius:10px;text-decoration:none;margin-top:10px}
    .log{margin-top:16px;text-align:left;background:#10141d;border-radius:10px;padding:12px;font-size:13px;color:#9aa4b4}
  </style>
</head>
<body>
  <div class="box">
    <div class="pill">${row.dethroned ? `👑 已被 ${esc(row.dethroned_by)} 掀翻` : `🔥 馆藏擂主 · 已守擂 ${row.defended_wins} 胜`}</div>
    <h1 style="font-size:22px;margin:14px 0 6px">馆长 ${esc(row.owner_tag)} 的闭馆群架擂台</h1>
    <p style="color:#f5c542;font-weight:700;margin:6px 0">${esc(ogDesc)}</p>
    <div class="pair">
      <div class="f">
        ${cardA ? `<img src="${esc(cardA.img_url)}" alt="${esc(cardA.short_title)}" />` : ""}
        <div style="font-weight:700;margin-top:6px;font-size:14px">${esc(cardA?.short_title || "Artifact")}</div>
        <div style="color:#8ab4f8;font-size:12px">${cardA ? Math.round(cardA.max_dim_cm) : "?"} cm · ${esc(cardA?.year_display || "")}</div>
      </div>
      <div style="font-weight:900;color:#f5c542;font-size:24px">VS</div>
      <div class="f">
        ${cardB ? `<img src="${esc(cardB.img_url)}" alt="${esc(cardB.short_title)}" />` : ""}
        <div style="font-weight:700;margin-top:6px;font-size:14px">${esc(cardB?.short_title || "Artifact")}</div>
        <div style="color:#8ab4f8;font-size:12px">${cardB ? Math.round(cardB.max_dim_cm) : "?"} cm · ${esc(cardB?.year_display || "")}</div>
      </div>
    </div>
    <a class="cta" href="${esc(playUrl)}">⚔️ 免登录 3 秒进场踢馆！</a>
    <p style="font-size:12px;color:#8b949e;margin-top:10px">0 卡新朋友可借用公开展柜直接开打，同时免费领取 4 个新手木箱！</p>
    ${recent.length ? `<div class="log"><strong>近期踢馆战报（共 ${row.challengers} 人挑战）：</strong>${recent.map((x) => `<div>• ${esc(x.tag)} — ${x.win ? "👑 踢馆成功" : "💀 挑战失败"} (${esc(x.score)})</div>`).join("")}</div>` : ""}
  </div>
</body>
</html>`;

  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
