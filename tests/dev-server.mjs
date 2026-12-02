// 本地全栈预览服务器（零 wrangler 依赖，使用 Node 内置 node:sqlite 真实驱动全部 V1.0 + Phase 0 表与动态路由）
// 用法：node --experimental-sqlite --no-warnings --import ./tests/register-json.mjs tests/dev-server.mjs [port]
import http from "node:http";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";

// Phase 0 兼容路由
import { onRequestPost as p0Deal } from "../functions/api/deal.js";
import { onRequestPost as p0Resolve } from "../functions/api/resolve.js";
import { onRequestPost as p0Feedback } from "../functions/api/feedback.js";

// V1.0 完整版路由
import { onRequestPost as v1Session } from "../functions/api/v1/session.js";
import { onRequestPost as v1Recover } from "../functions/api/v1/recover.js";
import { onRequestPost as v1AccountDelete } from "../functions/api/v1/account-delete.js";
import { onRequestPost as v1CrateOpen } from "../functions/api/v1/crate-open.js";
import { onRequestPost as v1ExhibitsClaim } from "../functions/api/v1/exhibits-claim.js";
import { onRequestPost as v1ExhibitsSnipe } from "../functions/api/v1/exhibits-snipe.js";
import { onRequestPost as v1ShowcaseSave } from "../functions/api/v1/showcase-save.js";
import { onRequestPost as v1DuelDeal } from "../functions/api/v1/duel-deal.js";
import { onRequestPost as v1DuelAct1 } from "../functions/api/v1/duel-act1.js";
import { onRequestPost as v1DuelResolve } from "../functions/api/v1/duel-resolve.js";
import { onRequestPost as v1ShareCreate } from "../functions/api/v1/share-create.js";
import { onRequestPost as v1SocialCreate } from "../functions/api/v1/social-create.js";
import { onRequestGet as v1SocialGet, onRequestPost as v1SocialClaim } from "../functions/api/v1/social-claim.js";
import { onRequestPost as v1ShopMock } from "../functions/api/v1/shop-mock.js";
import { onRequestPost as v1PassWeeklyPick } from "../functions/api/v1/pass-weekly-pick.js";
import { onRequestPost as v1OopbuyAuth } from "../functions/api/v1/oopbuy-auth.js";
import { onRequestGet as v1MissionsGet, onRequestPost as v1MissionsPost } from "../functions/api/v1/missions.js";
import { onRequestPost as v1OopbuyWebhook } from "../functions/api/v1/webhook/oopbuy.js";
import { onRequestPost as v1DustExchange } from "../functions/api/v1/dust-exchange.js";
import { onRequestGet as v1DuelHistory } from "../functions/api/v1/duel-history.js";
import { onRequestGet as v1AdminStats } from "../functions/api/v1/admin-stats.js";
import { onRequestGet as v1Leaderboard } from "../functions/api/v1/leaderboard.js";
import { onRequestPost as v1Checkin } from "../functions/api/v1/checkin.js";
import { onRequestPost as v1Blitz } from "../functions/api/v1/blitz.js";
import { onRequestPost as v1Gauntlet } from "../functions/api/v1/gauntlet.js";
import { onRequestGet as v1RoomGet, onRequestPost as v1RoomPost } from "../functions/api/v1/room.js";
import { onRequestGet as v1AdminCouponsGet, onRequestPost as v1AdminCouponsPost } from "../functions/api/v1/admin-coupons.js";
import { onRequestGet as v1BossGet, onRequestPost as v1BossPost } from "../functions/api/v1/boss.js";
import { onRequestGet as v1CupGet, onRequestPost as v1CupPost } from "../functions/api/v1/cup.js";
import { onRequestGet as v1WorkshopGet, onRequestPost as v1WorkshopPost } from "../functions/api/v1/workshop.js";
import { onRequestGet as v1BalatroGet, onRequestPost as v1BalatroPost } from "../functions/api/v1/balatro.js";
import { onRequestGet as v1MuseumGet, onRequestPost as v1MuseumPost } from "../functions/api/v1/museum.js";
import { onRequestGet as v1PeggleGet, onRequestPost as v1PegglePost } from "../functions/api/v1/peggle.js";
import { onRequestGet as v1ArcadeGet, onRequestPost as v1ArcadePost } from "../functions/api/v1/arcade.js";
import { onRequestPost as v1TelemetryPost } from "../functions/api/v1/telemetry.js";

// 服务端动态社交落地页与 og:image / 同源 Canvas 图代理 / 全局 OG 中间件
import { onRequestGet as ogGet } from "../functions/api/og/[code].js";
import { onRequestGet as imgProxyGet } from "../functions/api/img/[iid].js";
import { onRequestGet as rGet } from "../functions/r/[code].js";
import { onRequestGet as tGet } from "../functions/t/[code].js";
import { onRequestGet as gGet } from "../functions/g/[code].js";
import { onRequestGet as roomPageGet } from "../functions/room/[code].js";
import { onRequestGet as cardPageGet } from "../functions/c/[iid].js";
import { onRequestGet as arcadeIndexGet } from "../functions/arcade/index.js";
import { onRequestGet as arcadeGameGet } from "../functions/arcade/[game].js";
import { rewriteHomeOgHtml, applySecurityHeaders } from "../functions/_middleware.js";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
};

// 将 node:sqlite 包装为与 Cloudflare D1 100% 兼容的异步接口
export function createLocalD1(dbPath = ":memory:") {
  const db = new DatabaseSync(dbPath);
  db.exec(fsSync.readFileSync("schema.sql", "utf8"));
  db.exec(fsSync.readFileSync("migrations/0007_v1_core.sql", "utf8"));
  // 幂等执行 0008（避免已有本地 sqlite 重复 ALTER TABLE 报错）
  for (const migFile of ["migrations/0008_oopbuy_missions.sql", "migrations/0010_oopbuy_oauth_openid.sql"]) {
    const migSql = fsSync.readFileSync(migFile, "utf8");
    const existingCols = new Set(db.prepare("PRAGMA table_info(users)").all().map((c) => c.name));
    for (const stmt of migSql.split(";").map((s) => s.trim()).filter(Boolean)) {
      const m = stmt.match(/ALTER\s+TABLE\s+users\s+ADD\s+COLUMN\s+(\w+)/i);
      if (m && existingCols.has(m[1])) continue;
      db.exec(`${stmt};`);
    }
  }
  db.exec(fsSync.readFileSync("migrations/0009_duel_history.sql", "utf8"));
  db.exec(fsSync.readFileSync("migrations/0011_leaderboard_indexes.sql", "utf8"));
  db.exec(fsSync.readFileSync("migrations/0012_duel_rooms.sql", "utf8"));
  db.exec(fsSync.readFileSync("migrations/0013_v13_v14_growth_boss_cup.sql", "utf8"));
  db.exec(fsSync.readFileSync("migrations/0014_economy_ledger_and_redemptions.sql", "utf8"));
  db.exec(fsSync.readFileSync("migrations/0015_v1_funnel_events.sql", "utf8"));

  const wrapStmt = (sql, params = []) => ({
    bind: (...args) => wrapStmt(sql, args),
    run: async () => {
      const info = db.prepare(sql).run(...params);
      return { meta: { changes: info.changes, last_row_id: Number(info.lastInsertRowid || 0) } };
    },
    first: async () => db.prepare(sql).get(...params) || null,
    all: async () => ({ results: db.prepare(sql).all(...params) }),
  });

  return {
    raw: db,
    prepare: (sql) => wrapStmt(sql),
    // 严格模拟 Cloudflare D1 batch() 的单事务原子提交语义：任意一条语句抛错均自动 ROLLBACK 整批写入！
    batch: async (list) => {
      db.exec("BEGIN IMMEDIATE");
      try {
        const results = [];
        for (const s of list) {
          results.push(await s.run());
        }
        db.exec("COMMIT");
        return results;
      } catch (err) {
        try {
          db.exec("ROLLBACK");
        } catch {}
        throw err;
      }
    },
  };
}

export function createLocalEnv(dbPath = ":memory:", port = 8788) {
  const DB = createLocalD1(dbPath);
  const baseEnv = {
    MATCH_SECRET: "local-v1-preview-secret-0123456789abcdef",
    DB,
    // 模拟 Cloudflare Pages env.ASSETS 读取 public/data/meta_XX.json
    LOAD_ASSET_JSON: async (assetPath) => {
      const full = path.join("public", assetPath.replace(/^\/+/, ""));
      const txt = await fs.readFile(full, "utf8");
      return JSON.parse(txt);
    },
  };

  // 单测 (:memory:) 保持与生产默认一致（默认关闭 PAID_SHOP_ENABLED 与 ALLOW_TEST_MOCKS、不填默认 ADMIN_KEY/WEBHOOK_SECRET）；
  // 本地开发预览服（非 :memory:）启动时默认开启隔离测试开关并透传环境变量
  if (dbPath !== ":memory:") {
    baseEnv.ALLOW_TEST_MOCKS = "1";
    baseEnv.PAID_SHOP_ENABLED = "1";
    baseEnv.ADMIN_KEY = "local-admin-dev";
    const passKeys = [
      "MATCH_SECRET",
      "ADMIN_KEY",
      "R2_BASE",
      "OOPBUY_CLIENT_ID",
      "OOPBUY_CLIENT_SECRET",
      "OOPBUY_AUTH_BASE_PC",
      "OOPBUY_AUTH_BASE_H5",
      "OOPBUY_API_BASE",
      "OOPBUY_REDIRECT_URI",
      "OOPBUY_SCOPES",
      "OOPBUY_SILENT_SSO",
      "OOPBUY_MALL_URL",
      "OOPBUY_WEBHOOK_SECRET",
      "PAID_SHOP_ENABLED",
      "ALLOW_TEST_MOCKS",
    ];
    for (const k of passKeys) {
      if (process.env[k]) baseEnv[k] = process.env[k];
    }

    // 开启 MOCK_OOPBUY_IDP=1 时，在本机挂载完整的 OAuth 2.0 + PKCE (S256) 仿真授权服务器，离线可完整走完 302 回调联调
    if (process.env.MOCK_OOPBUY_IDP === "1") {
      const localOrigin = `http://localhost:${port}`;
      baseEnv.MOCK_OOPBUY_IDP = "1";
      baseEnv.OOPBUY_CLIENT_ID = baseEnv.OOPBUY_CLIENT_ID || "local_oopbuy_client";
      baseEnv.OOPBUY_CLIENT_SECRET = baseEnv.OOPBUY_CLIENT_SECRET || "local_oopbuy_secret";
      baseEnv.OOPBUY_AUTH_BASE_PC = baseEnv.OOPBUY_AUTH_BASE_PC || localOrigin;
      baseEnv.OOPBUY_AUTH_BASE_H5 = baseEnv.OOPBUY_AUTH_BASE_H5 || localOrigin;
      baseEnv.OOPBUY_API_BASE = baseEnv.OOPBUY_API_BASE || localOrigin;
      baseEnv.OOPBUY_REDIRECT_URI = baseEnv.OOPBUY_REDIRECT_URI || `${localOrigin}/auth/oopbuy/callback`;
      baseEnv.OOPBUY_SCOPES = baseEnv.OOPBUY_SCOPES || "openid profile internal_uid";
    }
  }
  return baseEnv;
}

// ===== 本地仿真 Oopbuy OAuth 2.0 + PKCE (S256) IdP（仅 MOCK_OOPBUY_IDP=1 时启用） =====
const mockIdpCodes = new Map(); // code -> { clientId, redirectUri, codeChallenge, openId, userId, nickname, exp }

function sha256Base64Url(str) {
  return crypto.createHash("sha256").update(str).digest("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function handleMockIdp(request, env) {
  if (env.MOCK_OOPBUY_IDP !== "1") return null;
  const url = new URL(request.url);

  // 1. 仿真 Oopbuy 授权页 GET /oauth/authorize
  if (request.method === "GET" && url.pathname === "/oauth/authorize") {
    const clientId = url.searchParams.get("client_id") || "";
    const redirectUri = url.searchParams.get("redirect_uri") || "";
    const state = url.searchParams.get("state") || "";
    const codeChallenge = url.searchParams.get("code_challenge") || "";
    const prompt = url.searchParams.get("prompt") || "";
    const approveUser = url.searchParams.get("_mock_approve") || "";
    const deny = url.searchParams.get("_mock_deny") || "";

    if (clientId !== env.OOPBUY_CLIENT_ID || redirectUri !== env.OOPBUY_REDIRECT_URI) {
      return new Response("Mock Oopbuy IdP: invalid client_id or redirect_uri", { status: 400 });
    }

    const cookieStr = request.headers.get("Cookie") || "";
    const mUser = cookieStr.match(/mock_oopbuy_session=([^;]+)/);
    const signedInName = mUser ? decodeURIComponent(mUser[1]) : "";

    // 模拟用户取消授权
    if (deny === "1") {
      const cb = new URL(redirectUri);
      cb.searchParams.set("error", "access_denied");
      cb.searchParams.set("error_description", "User cancelled");
      cb.searchParams.set("state", state);
      return new Response(null, { status: 302, headers: { Location: cb.toString() } });
    }

    // 签发 60 秒一次性 code 并 302 回跳合作方回调页
    const issueCodeAndRedirect = (nick) => {
      const code = `oa_c_${crypto.randomBytes(12).toString("hex")}`;
      const hash = crypto.createHash("sha256").update(`mock_idp:${nick.toLowerCase()}`).digest("hex");
      mockIdpCodes.set(code, {
        clientId,
        redirectUri,
        codeChallenge,
        openId: `op_${hash.slice(0, 24)}`,
        userId: `1899${parseInt(hash.slice(0, 6), 16) % 1000000}`,
        nickname: nick,
        exp: Date.now() + 60_000,
      });
      const cb = new URL(redirectUri);
      cb.searchParams.set("code", code);
      cb.searchParams.set("state", state);
      return new Response(null, {
        status: 302,
        headers: {
          Location: cb.toString(),
          "Set-Cookie": `mock_oopbuy_session=${encodeURIComponent(nick)}; Path=/; SameSite=Lax; Max-Age=3600`,
        },
      });
    };

    // prompt=none 静默探测：有模拟登录态直接发码回跳，否则返回 login_required
    if (prompt === "none") {
      if (signedInName) return issueCodeAndRedirect(signedInName);
      const cb = new URL(redirectUri);
      cb.searchParams.set("error", "login_required");
      cb.searchParams.set("error_description", "User is not authenticated");
      cb.searchParams.set("state", state);
      return new Response(null, { status: 302, headers: { Location: cb.toString() } });
    }

    if (approveUser) return issueCodeAndRedirect(approveUser);

    // 展示本地仿真 Oopbuy 登录授权页
    const qBase = new URL(url.toString());
    const mkLink = (extra) => {
      const u = new URL(qBase.toString());
      for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
      return u.pathname + u.search;
    };
    const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>本地仿真 Oopbuy OAuth 授权页</title>
      <style>body{margin:0;background:#0b0e14;color:#eef2f7;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:16px}
      .box{max-width:440px;width:100%;background:#141b2b;border:1px solid #f5c542;border-radius:16px;padding:24px}
      .btn{display:block;width:100%;padding:11px;border-radius:8px;border:0;font-weight:800;cursor:pointer;text-align:center;text-decoration:none;margin-top:10px}
      .gold{background:#f5c542;color:#111}.sec{background:#242e45;color:#eef2f7}.red{background:#471c22;color:#fca5a5}
      code{background:#0b0f18;padding:2px 6px;border-radius:4px;color:#f5c542;font-size:12px}</style></head><body>
      <div class="box">
        <div style="font-size:12px;color:#93c5fd;margin-bottom:6px">🧪 本地仿真 Oopbuy OAuth 2.0 + PKCE (S256) IdP</div>
        <h2 style="margin:0 0 8px;color:#f5c542">授权登录 Curio Clash</h2>
        <p style="font-size:12px;color:#94a3b8;line-height:1.6">
          client_id: <code>${clientId}</code><br>
          redirect_uri: <code>${redirectUri}</code><br>
          PKCE S256: <code>${codeChallenge.slice(0, 18)}…</code>
        </p>
        <a class="btn gold" href="${mkLink({ _mock_approve: "Alex_8821" })}">⚡ 以测试账号 Alex_8821 同意授权（302 回调）</a>
        <a class="btn sec" href="${mkLink({ _mock_approve: "Bella_Test" })}">🔑 以测试账号 Bella_Test 同意授权（测切号）</a>
        <a class="btn red" href="${mkLink({ _mock_deny: "1" })}">✕ 模拟取消授权（error=access_denied）</a>
      </div></body></html>`;
    return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
  }

  // 2. 仿真 Oopbuy 后端换票接口 POST /oauth/token（真校验 PKCE SHA256 与单次消费）
  if (request.method === "POST" && url.pathname === "/oauth/token") {
    return (async () => {
      const body = await request.json().catch(() => ({}));
      if (body.client_id !== env.OOPBUY_CLIENT_ID || body.client_secret !== env.OOPBUY_CLIENT_SECRET) {
        return new Response(JSON.stringify({ success: false, error: "invalid_client" }), { status: 401, headers: { "Content-Type": "application/json" } });
      }
      const rec = mockIdpCodes.get(body.code);
      mockIdpCodes.delete(body.code); // 原子单次消费
      if (!rec || Date.now() > rec.exp || rec.redirectUri !== body.redirect_uri) {
        return new Response(JSON.stringify({ success: false, error: "invalid_grant", error_description: "Code invalid or expired" }), { status: 400, headers: { "Content-Type": "application/json" } });
      }
      if (sha256Base64Url(String(body.code_verifier || "")) !== rec.codeChallenge) {
        return new Response(JSON.stringify({ success: false, error: "invalid_grant", error_description: "PKCE S256 verification failed" }), { status: 400, headers: { "Content-Type": "application/json" } });
      }
      return new Response(
        JSON.stringify({
          success: true,
          code: 200,
          message: "OK",
          result: {
            tokenType: "Bearer",
            accessToken: `oa_t_${crypto.randomBytes(12).toString("hex")}`,
            expiresIn: 7200,
            scope: env.OOPBUY_SCOPES,
            openId: rec.openId,
            userId: rec.userId,
            user: {
              openId: rec.openId,
              userId: rec.userId,
              nickname: rec.nickname,
              avatar: "",
              lang: "zh_CN",
              currencyCode: "USD",
              countryCode: "US",
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    })();
  }

  return null;
}

const POST_ROUTES = {
  "/api/deal": p0Deal,
  "/api/resolve": p0Resolve,
  "/api/feedback": p0Feedback,
  "/api/v1/session": v1Session,
  "/api/v1/recover": v1Recover,
  "/api/v1/account-delete": v1AccountDelete,
  "/api/v1/crate-open": v1CrateOpen,
  "/api/v1/exhibits-claim": v1ExhibitsClaim,
  "/api/v1/exhibits-snipe": v1ExhibitsSnipe,
  "/api/v1/showcase-save": v1ShowcaseSave,
  "/api/v1/duel-deal": v1DuelDeal,
  "/api/v1/duel-act1": v1DuelAct1,
  "/api/v1/duel-resolve": v1DuelResolve,
  "/api/v1/share-create": v1ShareCreate,
  "/api/v1/social-create": v1SocialCreate,
  "/api/v1/social-claim": v1SocialClaim,
  "/api/v1/shop-mock": v1ShopMock,
  "/api/v1/pass-weekly-pick": v1PassWeeklyPick,
  "/api/v1/oopbuy-auth": v1OopbuyAuth,
  "/api/v1/missions": v1MissionsPost,
  "/api/v1/webhook/oopbuy": v1OopbuyWebhook,
  "/api/v1/dust-exchange": v1DustExchange,
  "/api/v1/checkin": v1Checkin,
  "/api/v1/blitz": v1Blitz,
  "/api/v1/gauntlet": v1Gauntlet,
  "/api/v1/room": v1RoomPost,
  "/api/v1/admin-coupons": v1AdminCouponsPost,
  "/api/v1/boss": v1BossPost,
  "/api/v1/cup": v1CupPost,
  "/api/v1/workshop": v1WorkshopPost,
  "/api/v1/balatro": v1BalatroPost,
  "/api/v1/museum": v1MuseumPost,
  "/api/v1/peggle": v1PegglePost,
  "/api/v1/arcade": v1ArcadePost,
  "/api/v1/telemetry": v1TelemetryPost,
};

const GET_ROUTES = {
  "/api/v1/social-claim": v1SocialGet,
  "/api/v1/missions": v1MissionsGet,
  "/api/v1/duel-history": v1DuelHistory,
  "/api/v1/admin-stats": v1AdminStats,
  "/api/v1/leaderboard": v1Leaderboard,
  "/api/v1/room": v1RoomGet,
  "/api/v1/admin-coupons": v1AdminCouponsGet,
  "/api/v1/boss": v1BossGet,
  "/api/v1/cup": v1CupGet,
  "/api/v1/workshop": v1WorkshopGet,
  "/api/v1/balatro": v1BalatroGet,
  "/api/v1/museum": v1MuseumGet,
  "/api/v1/peggle": v1PeggleGet,
  "/api/v1/arcade": v1ArcadeGet,
};

export async function handleRequest(request, env) {
  const idpRes = handleMockIdp(request, env);
  if (idpRes) return idpRes;

  const url = new URL(request.url);
  const p = url.pathname;
  const waitUntil = (prom) => { Promise.resolve(prom).catch(() => {}); };

  if (request.method === "POST" && POST_ROUTES[p]) {
    return POST_ROUTES[p]({ request, env, waitUntil });
  }
  if (request.method === "GET" && GET_ROUTES[p]) {
    return GET_ROUTES[p]({ request, env, waitUntil });
  }

  // 动态路由：/api/og/:code, /r/:code, /t/:code, /g/:code
  if (request.method === "GET") {
    let m;
    if ((m = p.match(/^\/api\/og\/([A-Za-z0-9_-]+)$/))) {
      return ogGet({ params: { code: m[1] }, request, env });
    }
    if ((m = p.match(/^\/api\/img\/(\d+)$/))) {
      return imgProxyGet({ params: { iid: m[1] }, request, env });
    }
    if ((m = p.match(/^\/r\/([A-Za-z0-9_-]+)$/))) {
      return rGet({ params: { code: m[1] }, request, env });
    }
    if ((m = p.match(/^\/t\/([A-Za-z0-9_-]+)$/))) {
      return tGet({ params: { code: m[1] }, request, env });
    }
    if ((m = p.match(/^\/g\/([A-Za-z0-9_-]+)$/))) {
      return gGet({ params: { code: m[1] }, request, env });
    }
    if ((m = p.match(/^\/room\/([A-Za-z0-9_-]+)\/?$/))) {
      return roomPageGet({ params: { code: m[1] }, request, env });
    }
    if ((m = p.match(/^\/c\/(\d+)\/?$/))) {
      return cardPageGet({ params: { iid: m[1] }, request, env });
    }
    if (p === "/arcade" || p === "/arcade/") {
      return arcadeIndexGet({ request, env });
    }
    if ((m = p.match(/^\/arcade\/([A-Za-z0-9_-]+)\/?$/))) {
      return arcadeGameGet({ params: { game: m[1] }, request, env });
    }
  }

  return null;
}

// 直接作为命令行启动时监听 HTTP 服务（数据落盘到 .wrangler/local_v1.sqlite 方便刷新页面保存档）
if (import.meta.url === `file://${process.argv[1]}`) {
  fsSync.mkdirSync(".wrangler", { recursive: true });
  const port = +(process.argv[2] || 8788);
  const env = createLocalEnv(".wrangler/local_v1.sqlite", port);

  http
    .createServer(async (req, res) => {
      try {
        const url = new URL(req.url, `http://localhost:${port}`);
        let bodyBuf = undefined;
        if (req.method !== "GET" && req.method !== "HEAD") {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          bodyBuf = Buffer.concat(chunks);
        }
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) {
          if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
        }
        const webReq = new Request(url, { method: req.method, headers, body: bodyBuf });
        const out = await handleRequest(webReq, env);

        if (out) {
          const respHeaders = {};
          out.headers.forEach((v, k) => { respHeaders[k] = v; });
          res.writeHead(out.status, respHeaders);
          const buf = Buffer.from(await out.arrayBuffer());
          res.end(buf);
          return;
        }

        // 静态资源（防路径穿越 + 自动解析目录 index.html 如 /auth/oopbuy/callback）
        const rel = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\/+/, "");
        let full = path.resolve("public", rel);
        if (!full.startsWith(path.resolve("public"))) {
          res.writeHead(403);
          res.end("forbidden");
          return;
        }
        try {
          const st = await fs.stat(full);
          if (st.isDirectory()) full = path.join(full, "index.html");
        } catch {}
        let data = await fs.readFile(full);
        const ext = path.extname(full);
        const respHeaders = new Headers({
          "content-type": MIME[ext] || "application/octet-stream",
          "cache-control": "no-store, must-revalidate",
        });
        applySecurityHeaders(respHeaders);
        if (url.pathname === "/" || url.pathname === "/index.html") {
          data = Buffer.from(rewriteHomeOgHtml(data.toString("utf8"), url.origin), "utf8");
        }
        if (url.pathname === "/admin.html" || url.pathname === "/phase0.html") {
          respHeaders.set("X-Robots-Tag", "noindex, nofollow");
        }
        res.writeHead(200, Object.fromEntries(respHeaders.entries()));
        res.end(data);
      } catch (e) {
        if (e && e.code === "ENOENT") {
          res.writeHead(404);
          res.end("not found");
        } else {
          console.error(e);
          res.writeHead(500, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: String(e && e.message || e) }));
        }
      }
    })
    .listen(port, () => console.log(`Curio Clash V1.0 preview on http://localhost:${port}`));
}
