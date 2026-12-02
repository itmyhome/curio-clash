// 游乐场短链直达共享工具（支持 /arcade 与 /arcade/:game，浏览器 302 零延迟直达，社交爬虫返回专属 OG 卡片）

export const ARCADE_GAME_META = {
  suika: {
    id: "suika",
    icon: "🍉",
    title: "🍉 合成大西瓜 · Curio Suika | 奇珍游乐场",
    desc: "免登录即玩！11 阶大都会真实文物物理滚球合成，冲刺 2,200 分每日领免费木箱！",
  },
  survivors: {
    id: "survivors",
    icon: "⚔️",
    title: "⚔️ 博物馆午夜割草 · Museum Survivors | 奇珍游乐场",
    desc: "免登录即玩！闭馆后文物全活了，升级 6 大神器走位清屏，55 秒斩杀黄金法老王赢红木箱！",
  },
  tower: {
    id: "tower",
    icon: "📦",
    title: "📦 古董叠叠高 · Curio Tower | 奇珍游乐场",
    desc: "免登录即玩！单指精准摆锤盖楼冲顶，12 层领每日木箱、22 层赢每周高闪红木箱！",
  },
  peggle: {
    id: "peggle",
    icon: "🎱",
    title: "🎱 大都会物理弹珠台 · Curio Peggle | 奇珍游乐场",
    desc: "免登录即玩！8 大机关关卡 + 无尽大师赛 + 绿钉核爆特技，清光橙钉触发彩虹狂热通关！",
  },
  breaker: {
    id: "breaker",
    icon: "🧱",
    title: "🧱 奇珍破壁 · 弹球打砖块肉鸽 | 奇珍游乐场",
    desc: "免登录即玩！拉弓瞄准反弹角度，一发几十颗文物球钻缝清屏 + 7 大球体进化 + 每 5 波镇馆 Boss，冲破 10 波赢红木箱！",
  },
  rush: {
    id: "rush",
    icon: "🔫",
    title: "🔫 奇珍突围 · 向末日开炮倍增门 | 奇珍游乐场",
    desc: "免登录即玩！左右走位集火把红门 -5 打翻成蓝门 ×2，打爆奇珍补给桶捡散弹/穿透激光，冲破 3 关巨像 Boss 赢红木箱！",
  },
  match: {
    id: "match",
    icon: "🧺",
    title: "🧺 奇珍大扫货 · 开心找不停文物三消 | 奇珍游乐场",
    desc: "免登录即玩！真实大都会高清文物多层堆叠三消，7 格鎏金展托 + 撤回/移出/洗牌战术道具，扫清 3 关赢红木箱！",
  },
};

const GAME_ALIASES = {
  suika: "suika",
  watermelon: "suika",
  merge: "suika",
  survivors: "survivors",
  survivor: "survivors",
  grass: "survivors",
  vampire: "survivors",
  tower: "tower",
  stack: "tower",
  peggle: "peggle",
  pinball: "peggle",
  breaker: "breaker",
  bricks: "breaker",
  brick: "breaker",
  punball: "breaker",
  ball: "breaker",
  rush: "rush",
  gate: "rush",
  gates: "rush",
  shooter: "rush",
  doomsday: "rush",
  lastwar: "rush",
  match: "match",
  goods: "match",
  shelf: "match",
  tile: "match",
  sheep: "match",
  triple: "match",
  find: "match",
};

const BOT_UA_RE = /(Discordbot|Twitterbot|TelegramBot|Slackbot|WhatsApp|facebookexternalhit|LinkedInBot|bingbot|Googlebot|MicroMessenger)/i;

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/**
 * 归一化子游戏标识（支持常见英文别名），非法值返回空字符串
 */
export function normalizeArcadeGame(raw) {
  const key = String(raw || "").trim().toLowerCase();
  return GAME_ALIASES[key] || "";
}

/**
 * 构建 /arcade 或 /arcade/:game 的响应：
 * - 普通浏览器/App WebView：直接 302 跳转至 /?tab=arcade(&game=...) 并透传 ref/stage/power
 * - 社交分享爬虫：返回带定制 OG 标题/描述的轻量化 HTML（含自动跳转兜底）
 */
export function buildArcadeShortcutResponse(request, rawGame = "") {
  const url = new URL(request.url);
  const game = normalizeArcadeGame(rawGame || url.searchParams.get("game"));

  const target = new URL("/", url.origin);
  target.searchParams.set("tab", "arcade");
  if (game) target.searchParams.set("game", game);

  // 安全透传常用参数（邀新码、破纪录踢馆目标与发起人、弹珠台指定关卡与绿钉特技）
  const ref = (url.searchParams.get("ref") || "").trim().slice(0, 24);
  if (ref) target.searchParams.set("ref", ref);

  const beatRaw = Math.floor(Number(url.searchParams.get("beat") || url.searchParams.get("challenge_score")));
  const beat = Number.isFinite(beatRaw) && beatRaw > 0 && beatRaw <= 9999999 ? beatRaw : 0;
  const fromRaw = (url.searchParams.get("from") || "").trim().replace(/[<>]/g, "").slice(0, 28);
  if (game && beat > 0) {
    target.searchParams.set("beat", String(beat));
    if (fromRaw) target.searchParams.set("from", fromRaw);
  }

  const stage = Number(url.searchParams.get("stage"));
  if (game === "peggle" && Number.isInteger(stage) && stage >= 1 && stage <= 99) {
    target.searchParams.set("stage", String(stage));
  }
  const power = (url.searchParams.get("power") || "").trim().toLowerCase();
  if (game === "peggle" && ["multiball", "shockwave", "super_guide", "pierce_blade"].includes(power)) {
    target.searchParams.set("power", power);
  }

  const targetPath = `${target.pathname}${target.search}`;
  const ua = request.headers.get("user-agent") || "";
  if (!BOT_UA_RE.test(ua)) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: targetPath,
        "Cache-Control": "no-store",
      },
    });
  }

  const baseMeta = game
    ? ARCADE_GAME_META[game]
    : {
        icon: "🕹️",
        title: "🕹️ 奇珍游乐场 7 合 1 · Curio Arcade",
        desc: "免登录即玩！合成大西瓜 / 奇珍大扫货 / 奇珍突围 / 奇珍破壁 / 午夜割草 / 古董叠叠高 / 物理弹珠台，支持断点续玩并赢木箱与 Oopbuy 好礼！",
      };

  const unit = game === "tower" ? "层" : "分";
  const gameShort =
    game === "suika"
      ? "合成大西瓜"
      : game === "match"
        ? "奇珍大扫货"
        : game === "rush"
          ? "奇珍突围"
          : game === "breaker"
            ? "奇珍破壁"
            : game === "survivors"
              ? "午夜割草"
              : game === "tower"
                ? "古董叠叠高"
                : game === "peggle"
                  ? "物理弹珠台"
                  : "奇珍游乐场";
  const meta = game && beat > 0
    ? {
        icon: baseMeta.icon,
        title: `🔥 ${fromRaw || "神秘馆长"} 在《${baseMeta.icon} ${gameShort}》打出 ${beat.toLocaleString()} ${unit}，向你发起踢馆！`,
        desc: `免登录 1 秒接招！打破 TA 的 ${beat.toLocaleString()} ${unit} 纪录，赢每日免费木箱与 Oopbuy 好礼！`,
      }
    : baseMeta;

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(meta.title)}</title>
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Curio Clash × Oopbuy" />
  <meta property="og:title" content="${esc(meta.title)}" />
  <meta property="og:description" content="${esc(meta.desc)}" />
  <meta property="og:image" content="${esc(url.origin)}/og-home.png?v=2" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta http-equiv="refresh" content="0;url=${esc(targetPath)}" />
</head>
<body style="background:#0b0e14;color:#eef2f7;font-family:system-ui;text-align:center;padding:60px 16px">
  <div style="font-size:48px">${meta.icon}</div>
  <h1 style="font-size:20px;color:#f5c542">${esc(meta.title)}</h1>
  <p style="font-size:14px;color:#9aa4b4">${esc(meta.desc)}</p>
  <p><a href="${esc(targetPath)}" style="color:#f5c542;font-weight:800">立即进入游乐场 →</a></p>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" },
  });
}
