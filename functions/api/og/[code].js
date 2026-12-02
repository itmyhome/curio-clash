// GET /api/og/[code] —— 纯服务端按结构化对局数据生成 1200×630 SVG og:image 预览图（绝不接受客户端像素上传）
import { hydrateCards } from "../v1/_catalog.js";

const xmlEsc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));

export async function onRequestGet({ params, request, env }) {
  if (!env.DB) return new Response("DB missing", { status: 500 });
  const code = String(params.code || "").trim().toUpperCase().slice(0, 12);
  const row = await env.DB.prepare(`SELECT * FROM shared_matches WHERE code = ?`).bind(code).first();
  if (!row) return new Response("Not found", { status: 404 });

  let p;
  try { p = JSON.parse(row.payload_json); } catch { return new Response("Corrupt payload", { status: 500 }); }

  const hi = p.hi || {};
  const map = await hydrateCards([hi.p, hi.b].filter(Boolean), env, request.url);
  const cardA = map.get(Number(hi.p));
  const cardB = map.get(Number(hi.b));

  const titleA = xmlEsc(cardA ? cardA.short_title : "Artifact A").slice(0, 34);
  const titleB = xmlEsc(cardB ? cardB.short_title : "Artifact B").slice(0, 34);
  const cmA = cardA ? Math.round(cardA.max_dim_cm) : 30;
  const cmB = cardB ? Math.round(cardB.max_dim_cm) : 30;
  const maxCm = Math.max(175, cmA, cmB);
  const hGuard = Math.max(24, Math.round((175 / maxCm) * 90));
  const hA = Math.max(8, Math.round((cmA / maxCm) * 90));
  const hB = Math.max(8, Math.round((cmB / maxCm) * 90));

  const headline = xmlEsc((p.fl || "Curio Clash — After-Hours Artifact Brawl").slice(0, 82));
  const badge = row.dethroned
    ? `DETHRONED BY ${xmlEsc(row.dethroned_by)}`
    : row.defended_wins > 0
      ? `DEFENDED ${row.defended_wins} WINS · CHALLENGE THIS DECK`
      : `CURATOR ${xmlEsc(row.owner_tag)} · ${p.pw}-${p.bw}`;

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#141926"/>
      <stop offset="100%" stop-color="#0b0e14"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect x="28" y="24" width="1144" height="582" rx="18" fill="none" stroke="#2d374e" stroke-width="2"/>
  <rect x="380" y="38" width="440" height="36" rx="18" fill="${row.dethroned ? "#581c1c" : "#2b2410"}" stroke="${row.dethroned ? "#ff5d5d" : "#f5c542"}" stroke-width="2"/>
  <text x="600" y="62" text-anchor="middle" fill="${row.dethroned ? "#ff9b9b" : "#f5c542"}" font-family="system-ui,sans-serif" font-weight="800" font-size="16">${badge}</text>
  <text x="600" y="114" text-anchor="middle" fill="#eef2f7" font-family="system-ui,sans-serif" font-weight="800" font-size="24">${headline}</text>

  <rect x="64" y="148" width="460" height="230" rx="12" fill="#171d2b" stroke="${hi.aWins ? "#f5c542" : "#44282d"}" stroke-width="${hi.aWins ? 4 : 2}"/>
  <text x="294" y="228" text-anchor="middle" fill="#eef2f7" font-family="system-ui,sans-serif" font-weight="800" font-size="24">${titleA}</text>
  <text x="294" y="268" text-anchor="middle" fill="#8ab4f8" font-family="system-ui,sans-serif" font-weight="700" font-size="20">${cmA} cm · ${xmlEsc(cardA?.year_display || "")}</text>
  <text x="294" y="322" text-anchor="middle" fill="${hi.aWins ? "#f5c542" : "#ff5d5d"}" font-family="system-ui,sans-serif" font-weight="900" font-size="22">${hi.aWins ? (hi.mko ? "LESS SHATTERED" : "WINNER") : (hi.mko ? "SHATTERED" : "DEFEATED")} (${hi.hpA ?? 0} HP)</text>

  <text x="600" y="274" text-anchor="middle" fill="#f5c542" font-family="system-ui,sans-serif" font-weight="900" font-size="40">VS</text>

  <rect x="676" y="148" width="460" height="230" rx="12" fill="#171d2b" stroke="${!hi.aWins ? "#f5c542" : "#44282d"}" stroke-width="${!hi.aWins ? 4 : 2}"/>
  <text x="906" y="228" text-anchor="middle" fill="#eef2f7" font-family="system-ui,sans-serif" font-weight="800" font-size="24">${titleB}</text>
  <text x="906" y="268" text-anchor="middle" fill="#8ab4f8" font-family="system-ui,sans-serif" font-weight="700" font-size="20">${cmB} cm · ${xmlEsc(cardB?.year_display || "")}</text>
  <text x="906" y="322" text-anchor="middle" fill="${!hi.aWins ? "#f5c542" : "#ff5d5d"}" font-family="system-ui,sans-serif" font-weight="900" font-size="22">${!hi.aWins ? (hi.mko ? "LESS SHATTERED" : "WINNER") : (hi.mko ? "SHATTERED" : "DEFEATED")} (${hi.hpB ?? 0} HP)</text>

  <rect x="64" y="402" width="1072" height="140" rx="12" fill="#111622" stroke="#283247"/>
  <text x="600" y="424" text-anchor="middle" fill="#8b949e" font-family="system-ui,sans-serif" font-weight="700" font-size="13">TRUE PHYSICAL SCALE · VS 175 cm NIGHT GUARD</text>
  <line x1="110" y1="518" x2="1090" y2="518" stroke="#33415c" stroke-width="2"/>
  <rect x="264" y="${518 - hA}" width="${Math.max(10, Math.round(hA * 0.8))}" height="${hA}" fill="rgba(245,197,66,0.28)" stroke="#f5c542" stroke-width="2"/>
  <text x="294" y="536" text-anchor="middle" fill="#f5c542" font-family="system-ui,sans-serif" font-weight="700" font-size="13">${cmA} cm</text>
  <rect x="590" y="${518 - hGuard}" width="20" height="${hGuard}" rx="5" fill="#8ab4f8"/>
  <text x="600" y="536" text-anchor="middle" fill="#8ab4f8" font-family="system-ui,sans-serif" font-weight="700" font-size="13">175 cm Guard</text>
  <rect x="886" y="${518 - hB}" width="${Math.max(10, Math.round(hB * 0.8))}" height="${hB}" fill="rgba(255,93,93,0.24)" stroke="#ff6b6b" stroke-width="2"/>
  <text x="906" y="536" text-anchor="middle" fill="#ff6b6b" font-family="system-ui,sans-serif" font-weight="700" font-size="13">${cmB} cm</text>

  <text x="600" y="582" text-anchor="middle" fill="#f5c542" font-family="system-ui,sans-serif" font-weight="800" font-size="20">CURIO CLASH · Pry 4 Free Crates &amp; Challenge This Ghost Showcase!</text>
</svg>`;

  return new Response(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
