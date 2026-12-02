// GET /arcade/:game —— 快速直达游乐场指定小游戏（suika / survivors / tower / peggle）
import { buildArcadeShortcutResponse } from "./_shared.js";

export async function onRequestGet({ params, request }) {
  return buildArcadeShortcutResponse(request, params?.game || "");
}
