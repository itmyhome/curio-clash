// Cloudflare Pages 全局中间件：
// 1. 针对首页 HTML 动态补全绝对域名 og:image / twitter:image / og:url / canonical，适配任意海外自定义域名，解决 X/Reddit/Discord 社交爬虫不识别相对路径的问题
// 2. 为全站响应附加标准安全响应头（不覆盖具体路由自定义头）

/**
 * 将首页 HTML 中的相对 OG 封面地址改写为当前访问域名的绝对 HTTPS/HTTP 地址，并注入 og:url 与 canonical。
 *
 * @param {string} html 原始首页 HTML 字符串
 * @param {string} origin 当前请求协议与域名（如 https://playcurioclash.com）
 * @returns {string} 改写后的 HTML
 */
export function rewriteHomeOgHtml(html, origin) {
  if (typeof html !== "string" || !origin) return html;
  const safeOrigin = String(origin).replace(/\/+$/, "");
  let out = html.replaceAll('content="/og-home.png?v=3"', `content="${safeOrigin}/og-home.png?v=3"`);
  if (!out.includes('property="og:url"')) {
    out = out.replace(
      '<meta property="og:type" content="website" />',
      `<meta property="og:type" content="website" />\n  <meta property="og:url" content="${safeOrigin}/" />\n  <link rel="canonical" href="${safeOrigin}/" />`
    );
  }
  return out;
}

/**
 * 为响应附加基础安全响应头，同时保留原有业务头。
 *
 * @param {Headers} headers 可变响应头对象
 */
export function applySecurityHeaders(headers) {
  if (!headers.has("X-Content-Type-Options")) {
    headers.set("X-Content-Type-Options", "nosniff");
  }
  if (!headers.has("Referrer-Policy")) {
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  }
  if (!headers.has("Permissions-Policy")) {
    headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  }
}

export async function onRequest(context) {
  const response = await context.next();
  const req = context.request;
  const url = new URL(req.url);
  const pathname = url.pathname;
  const contentType = response.headers.get("Content-Type") || "";

  // 仅对首页（/ 或 /index.html）且成功返回的 HTML 执行动态 OG 绝对地址改写
  const isHomeHtml =
    req.method === "GET" &&
    response.status === 200 &&
    (pathname === "/" || pathname === "/index.html") &&
    contentType.includes("text/html");

  if (isHomeHtml) {
    try {
      const rawHtml = await response.text();
      const rewritten = rewriteHomeOgHtml(rawHtml, url.origin);
      const headers = new Headers(response.headers);
      headers.delete("Content-Length");
      headers.set("Cache-Control", "public, max-age=0, must-revalidate");
      applySecurityHeaders(headers);
      return new Response(rewritten, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    } catch {
      // 极端异常时回退原响应，避免阻断首页渲染
      return response;
    }
  }

  // 非首页请求仅轻量附加安全头（避免拷贝流式二进制响应体，保持零额外内存开销）
  try {
    const headers = new Headers(response.headers);
    applySecurityHeaders(headers);
    if (pathname === "/admin.html" || pathname === "/phase0.html") {
      headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch {
    return response;
  }
}
