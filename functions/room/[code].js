// GET /room/[code] —— 6 位码 1v1 好友心理约战房短链（真人浏览器 302 零延迟进房，社交爬虫返回带真图 OG 约战卡片）
const BOT_UA_RE = /(Discordbot|Twitterbot|TelegramBot|Slackbot|WhatsApp|facebookexternalhit|LinkedInBot|bingbot|Googlebot|MicroMessenger)/i;
const BROWSER_UA_RE = /Mozilla\/5\.0/i;

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export async function onRequestGet({ params, request, env }) {
  if (!env.DB) return new Response("Database not configured", { status: 500 });
  const code = String(params.code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
  const url = new URL(request.url);
  const origin = url.origin;
  let ref = (url.searchParams.get("ref") || "").trim().slice(0, 24);

  const room = await env.DB.prepare(
    `SELECT code, host_id, host_name, status, created_at FROM duel_rooms WHERE code = ?`
  )
    .bind(code)
    .first();

  if (!room) {
    return new Response(
      `<!doctype html><html lang="zh-CN"><body style="background:#0c0f16;color:#eef2f7;font-family:system-ui;text-align:center;padding:60px 16px">
        <h2>⚔️ 约战房间不存在或已过期</h2>
        <p><a href="/" style="color:#f5c542;font-weight:800">免费撬 4 个博物馆木箱开打 →</a></p>
      </body></html>`,
      { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  // 若链接未带 ref，自动补全房主的邀新码，确保好友进房即计入拉新归因！
  if (!ref && room.host_id) {
    const host = await env.DB.prepare(`SELECT ref_code FROM users WHERE id = ?`).bind(room.host_id).first();
    if (host?.ref_code) ref = host.ref_code;
  }

  const target = new URL("/", origin);
  target.searchParams.set("room", room.code);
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

  const hostDisplay = room.host_name || "神秘馆长";
  const isWaiting = room.status === "WAITING";
  const ogTitle = isWaiting
    ? `⚔️ 馆长 ${hostDisplay} 发来 1v1 心理约战！房间码【${room.code}】`
    : `⚔️ 奇珍对撞 1v1 约战房【${room.code}】· ${hostDisplay}`;
  const ogDesc = isWaiting
    ? "免登录 0 卡也能 3 秒进房开打！自动借用博物馆公开展柜，同步 Ban 1 + 暗招心理博弈，点击直达！"
    : "该场 1v1 约战已满员或完赛，点开立即免费撬 4 个博物馆木箱创建你的约战房！";
  const ogImg = `${origin}/og-home.png?v=2`;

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
  <meta property="og:image" content="${esc(ogImg)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:image" content="${esc(ogImg)}" />
  <meta http-equiv="refresh" content="0;url=${esc(targetPath)}" />
</head>
<body style="margin:0;background:#0c0f16;color:#eef2f7;font-family:system-ui,-apple-system,sans-serif;display:flex;justify-content:center;padding:34px 14px">
  <div style="max-width:480px;width:100%;background:#151a25;border:2px solid #58a6ff;border-radius:16px;padding:26px;text-align:center">
    <div style="font-size:48px">⚡</div>
    <h1 style="font-size:21px;margin:10px 0;color:#fff">${esc(ogTitle)}</h1>
    <p style="font-size:13.5px;color:#9aa4b4;line-height:1.6">${esc(ogDesc)}</p>
    <a href="${esc(targetPath)}" style="display:inline-block;background:#f5c542;color:#111;font-weight:900;padding:13px 26px;border-radius:10px;text-decoration:none;margin-top:14px">⚡ 立即免登录进房开打 →</a>
  </div>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=120" },
  });
}
