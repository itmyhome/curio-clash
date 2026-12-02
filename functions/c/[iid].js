// GET /c/[iid] —— 单张大都会奇珍藏品炫耀分享短链（真人浏览器 302 零延迟进站围观抽同款，社交爬虫返回真实高清文物 OG 卡片）
import { getCard, hydrateCards } from "../api/v1/_catalog.js";

const BOT_UA_RE = /(Discordbot|Twitterbot|TelegramBot|Slackbot|WhatsApp|facebookexternalhit|LinkedInBot|bingbot|Googlebot|MicroMessenger)/i;
const BROWSER_UA_RE = /Mozilla\/5\.0/i;

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export async function onRequestGet({ params, request, env }) {
  const iid = Math.floor(Number(params?.iid));
  const url = new URL(request.url);
  const origin = url.origin;

  const baseCard = Number.isInteger(iid) && iid > 0 ? getCard(iid) : null;
  if (!baseCard) {
    return new Response(
      `<!doctype html><html lang="zh-CN"><body style="background:#0c0f16;color:#eef2f7;font-family:system-ui;text-align:center;padding:60px 16px">
        <h2>🏛️ 未找到该件博物馆藏品</h2>
        <p><a href="/" style="color:#f5c542;font-weight:800">进入奇珍对撞免费撬 4 箱 →</a></p>
      </body></html>`,
      { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  const ref = (url.searchParams.get("ref") || "").trim().slice(0, 24);
  const from = (url.searchParams.get("from") || "").trim().replace(/[<>]/g, "").slice(0, 28);

  const target = new URL("/", origin);
  target.searchParams.set("card", String(iid));
  if (from) target.searchParams.set("from", from);
  if (ref) target.searchParams.set("ref", ref);
  const targetPath = `${target.pathname}${target.search}`;

  const ua = request.headers.get("user-agent") || "";
  const isHumanBrowser = BROWSER_UA_RE.test(ua) && !BOT_UA_RE.test(ua) && url.searchParams.get("preview") !== "1";
  if (isHumanBrowser) {
    return new Response(null, {
      status: 302,
      headers: { Location: targetPath, "Cache-Control": "no-store" },
    });
  }

  const map = await hydrateCards([iid], env, request.url);
  const card = map.get(iid) || baseCard;
  const imgUrl = `${origin}/api/img/${iid}`;
  const starBadge = card.iconic ? `⭐ 镇馆 ${card.tier}` : card.tier;
  const sender = from || "神秘馆长";
  const ogTitle = `🏛️ ${sender} 在《奇珍对撞》晒出了【${starBadge}】${card.short_title || "大都会珍宝"}！`;
  const ogDesc = `真实物理尺寸 ${Math.round(card.max_dim_cm || 0)} cm · ${card.year_display || ""} · 点开免登录免费撬 4 个博物馆木箱抽同款！`;

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(ogTitle)}</title>
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="奇珍对撞 · Curio Clash" />
  <meta property="og:title" content="${esc(ogTitle)}" />
  <meta property="og:description" content="${esc(ogDesc)}" />
  <meta property="og:image" content="${esc(imgUrl)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:image" content="${esc(imgUrl)}" />
  <meta http-equiv="refresh" content="0;url=${esc(targetPath)}" />
</head>
<body style="margin:0;background:#0c0a09;color:#eee6d8;font-family:Georgia,system-ui,sans-serif;display:flex;justify-content:center;padding:30px 14px">
  <div style="max-width:480px;width:100%;background:#171310;border:1.5px solid #d4af63;border-radius:14px;padding:24px;text-align:center">
    <div style="color:#d4af63;font-weight:800;font-size:12px;letter-spacing:.12em">${esc(starBadge)} · THE MET OPEN ACCESS</div>
    <h1 style="font-size:22px;margin:10px 0;color:#f3ead8">${esc(card.short_title || "Museum Artifact")}</h1>
    <img src="${esc(imgUrl)}" alt="${esc(card.short_title || "")}" style="max-width:100%;max-height:240px;border-radius:8px;background:#0a0908;padding:6px;border:1px solid rgba(212,175,99,.3)" />
    <p style="font-size:13px;color:#9a8f7f;margin:12px 0;font-family:system-ui,sans-serif">${esc(ogDesc)}</p>
    <a href="${esc(targetPath)}" style="display:inline-block;background:linear-gradient(180deg,#e2c278,#b88c38);color:#140f0a;font-weight:800;padding:12px 24px;border-radius:8px;text-decoration:none;font-family:system-ui,sans-serif">进入午夜鉴宝与馆藏 →</a>
  </div>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" },
  });
}
