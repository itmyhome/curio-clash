// GET /g/[code] —— 吐槽赠礼拉新箱短链（真人浏览器 302 秒进拆礼盒，社交爬虫返回带真图 OG 卡片）
const BOT_UA_RE = /(Discordbot|Twitterbot|TelegramBot|Slackbot|WhatsApp|facebookexternalhit|LinkedInBot|bingbot|Googlebot|MicroMessenger)/i;
const BROWSER_UA_RE = /Mozilla\/5\.0/i;

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export async function onRequestGet({ params, request, env }) {
  if (!env.DB) return new Response("Database not configured", { status: 500 });
  const code = String(params.code || "").trim().toUpperCase().slice(0, 12);
  const url = new URL(request.url);
  const origin = url.origin;
  let ref = (url.searchParams.get("ref") || "").trim().slice(0, 24);
  const link = await env.DB.prepare(`SELECT * FROM social_links WHERE code = ? AND kind = 'gift'`).bind(code).first();

  if (!link) {
    return new Response(`<!doctype html><html lang="zh-CN"><body style="background:#0e1015;color:#eef2f7;font-family:system-ui;text-align:center;padding:60px"><h2>🎁 赠礼木箱不存在或已失效</h2><a href="/" style="color:#f5c542;font-weight:800">进入奇珍对撞免费撬 4 箱 →</a></body></html>`, { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } });
  }

  if (!ref && link.creator_id) {
    const owner = await env.DB.prepare(`SELECT ref_code FROM users WHERE id = ?`).bind(link.creator_id).first();
    if (owner?.ref_code) ref = owner.ref_code;
  }

  const target = new URL("/", origin);
  target.searchParams.set("gift", link.code);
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

  const ogTitle = `🎁 馆长 ${link.creator_tag} 寄给你一个密封博物馆奇珍礼盒！`;
  const ogDesc = link.note || "免登录零门槛一键拆箱收文物，再送 4 个新手免费木箱！";
  const ogImg = `${origin}/og-home.png?v=3`;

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
    body{margin:0;background:#0c0f16;color:#eef2f7;font-family:system-ui;display:flex;justify-content:center;padding:34px 14px}
    .box{max-width:460px;width:100%;background:#151a25;border:2px solid #f5c542;border-radius:16px;padding:26px;text-align:center}
    .cta{display:inline-block;background:#f5c542;color:#111;font-weight:900;padding:14px 24px;border-radius:10px;text-decoration:none;margin-top:16px}
  </style>
</head>
<body>
  <div class="box">
    <div style="font-size:48px">🎁</div>
    <h1 style="font-size:21px;margin:10px 0">${esc(link.creator_tag)} 送你一件大都会博物馆奇珍！</h1>
    ${link.note ? `<p style="background:#10141d;padding:12px;border-radius:8px;border-left:3px solid #f5c542;font-style:italic;color:#fae08c">“${esc(link.note)}”</p>` : ""}
    <p style="font-size:13px;color:#9aa4b4">${link.status === "open" ? "免登录零门槛直接拆箱收入图鉴 + 免费领 4 个新手木箱！" : "这个礼盒已被捷足先登啦，点下方照样免费领 4 个新手木箱！"}</p>
    <a class="cta" href="${esc(targetUrl)}">🔨 立即撬开礼盒收下！</a>
  </div>
</body>
</html>`;
  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
