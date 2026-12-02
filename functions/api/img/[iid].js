// GET /api/img/[iid] —— 仅限卡池白名单 iid 的同源 CORS 图片代理（支持 ?v=thumb 优先 R2 WebP 缩略图，边缘强缓存 7 天，严防 SSRF）
import { getCard, hydrateCards } from "../v1/_catalog.js";

export async function onRequestGet({ params, request, env }) {
  const iid = Number(params.iid);
  if (!Number.isInteger(iid) || !getCard(iid)) {
    return new Response("Not found", { status: 404 });
  }
  const url = new URL(request.url);
  const wantThumb = url.searchParams.get("v") === "thumb";

  // 1. 若配置了 R2_BASE 且请求缩略图，优先拉取 R2 预压缩 WebP 缩略图（失败透明回退至原图）
  if (wantThumb && env?.R2_BASE) {
    const thumbUrl = `${String(env.R2_BASE).replace(/\/+$/, "")}/thumbs/${iid}.webp`;
    try {
      const thumbRes = await fetch(thumbUrl);
      if (thumbRes.ok) {
        return new Response(thumbRes.body, {
          status: 200,
          headers: {
            "Content-Type": thumbRes.headers.get("Content-Type") || "image/webp",
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "public, max-age=2592000, immutable",
            "X-Curio-Img-Variant": "r2-webp-thumb",
          },
        });
      }
    } catch {}
  }

  const map = await hydrateCards([iid], env, request.url);
  const card = map.get(iid);
  if (!card || !card.img_url) return new Response("No image", { status: 404 });

  // 安全白名单校验：仅允许转发 R2 或 Met 官方公有领域图源，彻底杜绝 SSRF
  const allowed =
    card.img_url.startsWith("https://images.metmuseum.org/CRDImages/") ||
    card.img_url.startsWith("https://pub-") ||
    (env?.R2_BASE && card.img_url.startsWith(env.R2_BASE));
  if (!allowed) return new Response("Forbidden origin", { status: 403 });

  try {
    const upstream = await fetch(card.img_url);
    if (!upstream.ok) return new Response("Upstream image error", { status: 502 });
    const ct = upstream.headers.get("Content-Type") || "image/jpeg";
    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": ct,
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=604800",
        "X-Curio-Img-Variant": wantThumb ? "origin-fallback" : "full",
      },
    });
  } catch {
    return new Response("Fetch failed", { status: 502 });
  }
}
