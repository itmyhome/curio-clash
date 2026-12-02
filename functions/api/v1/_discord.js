// 🤖 V1.4 Discord 官方频道高光捷报异步播报器（基于 waitUntil 零延迟投递，未配 DISCORD_WEBHOOK_URL 时安全静默跳过）

const COLOR_GOLD = 0xf5c542;
const COLOR_PURPLE = 0xc084fc;
const COLOR_RED = 0xff5d5d;
const COLOR_GREEN = 0x3fb950;

/**
 * 异步推送高光捷报至 Discord Webhook（绝不阻塞或抛错影响游戏主请求）
 * @param {object} env Cloudflare Worker 环境变量（需配置 DISCORD_WEBHOOK_URL）
 * @param {function|undefined} waitUntil Cloudflare Pages Functions context.waitUntil
 * @param {object} event { type, playerName, title, description, thumbnailUrl, fields, url, color }
 */
export function notifyDiscordHighlight(env, waitUntil, event) {
  const hookUrl = String(env?.DISCORD_WEBHOOK_URL || "").trim();
  if (!hookUrl || !hookUrl.startsWith("https://")) return false;

  const siteUrl = String(env?.PUBLIC_SITE_URL || "https://curio-phase0-test.pages.dev").replace(/\/+$/, "");
  const colorMap = {
    ur_pull: COLOR_GOLD,
    blitz_streak: COLOR_PURPLE,
    blitz_bust: COLOR_RED,
    dethroned: COLOR_GOLD,
    boss_slain: COLOR_GREEN,
  };

  const embed = {
    title: String(event.title || "🏛️ Curio Clash Live Alert").slice(0, 250),
    description: String(event.description || "").slice(0, 1000),
    url: event.url || siteUrl,
    color: event.color || colorMap[event.type] || COLOR_GOLD,
    timestamp: new Date().toISOString(),
    footer: { text: "Curio Clash × Oopbuy · Free 24,081 Museum Artifacts Brawl" },
  };
  if (event.thumbnailUrl && String(event.thumbnailUrl).startsWith("https://")) {
    embed.thumbnail = { url: event.thumbnailUrl };
  }
  if (Array.isArray(event.fields) && event.fields.length) {
    embed.fields = event.fields.slice(0, 4).map((f) => ({
      name: String(f.name || "").slice(0, 120),
      value: String(f.value || "").slice(0, 240),
      inline: f.inline !== false,
    }));
  }

  const task = (async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    try {
      await fetch(hookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "Curio Clash Night Guard",
          embeds: [embed],
        }),
        signal: ctrl.signal,
      });
    } catch {
      // 网络波动或 Discord 限流时静默忽略，绝不影响核心对局与开箱
    } finally {
      clearTimeout(timer);
    }
  })();

  if (typeof waitUntil === "function") {
    try {
      waitUntil(task);
    } catch {}
  }
  return true;
}
