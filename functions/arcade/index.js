// GET /arcade —— 快速直达奇珍游乐场大厅（支持透传 ?ref= 与 ?game=）
import { buildArcadeShortcutResponse } from "./_shared.js";

export async function onRequestGet({ request }) {
  return buildArcadeShortcutResponse(request, "");
}
