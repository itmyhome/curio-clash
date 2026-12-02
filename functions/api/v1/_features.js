// V1.0 独立游戏化特性开关（Feature Flags）统一配置中心
// 默认运行在 CURIO_EDITION="indie_v1"（独立反氪金策略卡牌模式）；设置 CURIO_EDITION="full" 可一键切回全功能模式

export const INDIE_BOARDS = ["balatro_hand", "blitz"];
export const FULL_BOARDS = [
  "balatro_hand",
  "blitz",
  "wins",
  "collection",
  "streak",
  "referrals",
  "suika",
  "survivors",
  "tower",
  "peggle",
  "breaker",
  "rush",
  "match",
];

/**
 * 解析当前部署形态：默认 "indie_v1"，仅当显式配置 CURIO_EDITION="full" 时开启全量旧模块。
 * @param {Record<string, any>} env Cloudflare Worker / Pages 环境变量
 * @returns {"indie_v1" | "full"}
 */
export function getEditionMode(env) {
  const raw = String(env?.CURIO_EDITION ?? "indie_v1").trim().toLowerCase();
  return raw === "full" ? "full" : "indie_v1";
}

/**
 * 构造前后端共享的特性开关快照，随 buildClientProfile 下发。
 * @param {Record<string, any>} env Cloudflare Worker / Pages 环境变量
 */
export function resolveEditionFeatures(env) {
  const edition = getEditionMode(env);
  const isIndie = edition === "indie_v1";

  // 独立游戏 V1.0 默认彻底剥离电商联动，除非在测试/合作环境显式指定 OOPBUY_INTEGRATION_ENABLED="1"
  const oopbuyEnabled = isIndie
    ? String(env?.OOPBUY_INTEGRATION_ENABLED ?? "0") === "1"
    : String(env?.OOPBUY_INTEGRATION_ENABLED ?? "1") !== "0";

  return {
    edition,
    is_indie_v1: isIndie,
    default_tab: isIndie ? "blitz" : "crates",
    oopbuy_enabled: oopbuyEnabled,
    arcade_enabled: !isIndie,
    duel_enabled: !isIndie,
    legacy_pve_enabled: !isIndie,
    checkin_enabled: !isIndie,
    daily_seed_enabled: true,
    unlimited_blitz: true,
    boards: isIndie ? INDIE_BOARDS : FULL_BOARDS,
    hide_total_players_under: isIndie ? 100 : 0,
  };
}
