// GET /t/[code] —— 馆际异步换卡短链（真人浏览器 302 零延迟直达换卡弹窗，社交爬虫返回真图 OG 卡片）
import { hydrateCards } from "../api/v1/_catalog.js";

const BOT_UA_RE = /(Discordbot|Twitterbot|TelegramBot|Slackbot|WhatsApp|facebookexternalhit|LinkedInBot|bingbot|Googlebot|MicroMessenger)/i;
const BROWSER_UA_RE = /Mozilla\/5\.0/i;

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export async function onRequestGet({ params, request, env }) {
  if (!env.DB) return new Response("Database not configured", { status: 500 });
  const code = String(params.code || "").trim().toUpperCase().slice(0, 12);
  const url = new URL(request.url);
  const origin = url.origin;
  let ref = (url.searchParams.get("ref") || "").trim().slice(0, 24);
  const link = await env.DB.prepare(`SELECT * FROM social_links WHERE code = ? AND kind = 'trade'`).bind(code).first();

  if (!link) {
    return new Response(`<!doctype html><html lang="zh-CN"><body style="background:#0e1015;color:#eef2f7;font-family:system-ui;text-align:center;padding:60px"><h2>🤝 换卡函不存在或已失效</h2><a href="/" style="color:#f5c542;font-weight:800">进入奇珍对撞免费撬 4 箱 →</a></body></html>`, { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } });
  }

  if (!ref && link.creator_id) {
    const owner = await env.DB.prepare(`SELECT ref_code FROM users WHERE id = ?`).bind(link.creator_id).first();
    if (owner?.ref_code) ref = owner.ref_code;
  }

  const target = new URL("/", origin);
  target.searchParams.set("trade", link.code);
  if (ref) target.searchParams.set("ref", ref);
  const targetUrl = `${target.pathname}${target.search}`;

  const ua = request.headers.get("user-agent") || "";
  const isHumanBrowser = BROWSER_UA_RE.test(ua) && !BOT_UA_RE.test(ua) && url.searchParams.get("preview") !== "1";
  if (isHumanBrowser) {
    return new Response(null, {
      status: 302,
      headers: { Location: targetUrl, "Cache-Control": "no-store" },
    });
  }

  let card = null;
  if (!link.is_blind || link.status !== "open") {
    const map = await hydrateCards([link.offer_iid], env, request.url);
    card = map.get(link.offer_iid);
  }
  const ogTitle = link.is_blind
    ? `🎲 ${link.creator_tag} 发来一份神秘 ${link.offer_tier} 级盲盒换卡！（MYSTERY BLIND SWAP）`
    : `🤝 ${link.creator_tag} 想用《${card?.short_title || "博物馆文物"}》(${link.offer_tier}) 和你同档 1 换 1！`;
  const ogDesc = link.note || `公平同档 1 换 1 · 新馆长免费领 4 个新手箱 + 首单免重复卡特权！`;
  const ogImg = card ? `${origin}/api/img/${card.iid}` : `${origin}/og-home.png?v=3`;

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(ogTitle)}</title>
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${esc(ogTitle)}" />
  <meta property="og:description" content="${esc(ogDesc)}" />
  <meta property="og:image" content="${esc(ogImg)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:image" content="${esc(ogImg)}" />
  <meta http-equiv="refresh" content="0;url=${esc(targetUrl)}" />
  <style>
    body{margin:0;background:#0c0f16;color:#eef2f7;font-family:system-ui;display:flex;justify-content:center;padding:30px 14px}
    .box{max-width:480px;width:100%;background:#151a25;border:1px solid #303a52;border-radius:16px;padding:24px;text-align:center}
    .cta{display:inline-block;background:#f5c542;color:#111;font-weight:900;padding:13px 24px;border-radius:10px;text-decoration:none;margin-top:14px}
  </style>
</head>
<body>
  <div class="box">
    <div style="color:#f5c542;font-weight:800;font-size:13px">${link.is_blind ? "🎲 MYSTERY BLIND SWAP · 神秘盲盒互换" : "🤝 馆际同档文物 1 换 1"} · ${esc(link.offer_tier)}</div>
    <h1 style="font-size:20px;margin:10px 0">${esc(link.creator_tag)} ${link.status === "open" ? "邀你互换藏品！" : "已完成本次交换"}</h1>
    ${link.is_blind && link.status === "open"
      ? `<div style="padding:32px 16px;background:#0e121b;border:2px dashed #f5c542;border-radius:12px;margin:14px 0;font-size:17px;font-weight:800">📦 密封 ${esc(link.offer_tier)} 级盲盒换卡箱<div style="font-size:12px;color:#8b949e;margin-top:6px">成交瞬间双方同步开箱揭晓！</div></div>`
      : card ? `<img src="${esc(ogImg)}" style="max-width:100%;max-height:220px;border-radius:8px;background:#090b0f;padding:6px" /><div style="font-weight:800;margin-top:8px">${esc(card.short_title)}</div><div style="color:#8ab4f8;font-size:13px">${Math.round(card.max_dim_cm)} cm · ${esc(card.year_display)}</div>` : ""}
    ${link.note ? `<p style="background:#10141d;padding:10px;border-radius:8px;font-style:italic;color:#d6deeb">“${esc(link.note)}”</p>` : ""}
    <a class="cta" href="${esc(targetUrl)}">${link.status === "open" ? "🤝 立即打开奇珍对撞成交" : "🔨 免费撬 4 箱开启奇珍对撞"}</a>
  </div>
</body>
</html>`;
  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
