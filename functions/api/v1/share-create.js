// POST /api/v1/share-create —— 仅在点击分享链接时落库百字节结构化对局，签发 7 位 /r/{code} 群聊攻守擂台短链
import { secretOrNull } from "../_shared.js";
import { jsonWithCookie, loadUserFromRequest, randomCode, verifyJsonToken } from "./_auth.js";

export async function onRequestPost({ request, env }) {
  const secret = secretOrNull(env);
  if (!secret) return jsonWithCookie({ error: "Server is not configured" }, 500);
  if (!env.DB) return jsonWithCookie({ error: "Database not configured" }, 500);

  const user = await loadUserFromRequest(request, env);
  if (!user) return jsonWithCookie({ error: "Session required" }, 401);

  const body = await request.json().catch(() => ({}));
  const data = await verifyJsonToken(body.share_token, secret);
  if (!data || data.u !== user.id) {
    return jsonWithCookie({ error: "Invalid share token" }, 400);
  }

  const code = randomCode(7);
  const payload = {
    pw: data.pw,
    bw: data.bw,
    mw: data.mw,
    hi: data.hi,
    fl: data.fl,
    flz: data.flz,
    ghost_deck: data.gd || [],
    dethroned_prev: data.deth || "",
    ref_code: user.ref_code,
  };

  await env.DB.prepare(
    `INSERT INTO shared_matches (code, owner_id, owner_tag, payload_json) VALUES (?, ?, ?, ?)`
  )
    .bind(code, user.id, user.short_tag, JSON.stringify(payload))
    .run();

  const origin = new URL(request.url).origin;
  return jsonWithCookie({
    ok: true,
    code,
    url: `${origin}/r/${code}`,
    og_image: `${origin}/api/og/${code}`,
  });
}
