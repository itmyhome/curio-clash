// 离线双语卡名清洗与精选核心池筛选脚本
// 用法：node --import ./tests/register-json.mjs scripts/build_display_names.mjs
// 输出：统计清洗后的 2 行可读英文标题长度，并导出 Top 1,800 高视觉辨识度/强反差核心文物待翻译清单
import fs from "node:fs";
import path from "node:path";
import { getAllCards } from "../functions/api/v1/_catalog.js";

function cleanEnTitle(rawTitle) {
  let s = String(rawTitle || "").trim();
  if (!s) return "Untitled Artifact";
  if (s.length > 26) {
    s = s.replace(/\s*\([^)]{8,}\)\s*$/g, "").replace(/\s*\[[^\]]{6,}\]\s*$/g, "");
  }
  const sepIdx = s.search(/[;:—–]/);
  if (sepIdx >= 8 && s.length > 36) s = s.slice(0, sepIdx).trim();
  return s.replace(/[,;:\-–—\s]+$/, "").trim() || String(rawTitle || "").trim();
}

const all = getAllCards();
let shortened = 0;
const scored = all.map((c) => {
  const clean = cleanEnTitle(c.short_title || c.title || "");
  if (clean !== (c.short_title || c.title || "")) shortened++;
  // 评分优先挑选：镇馆名作、UR/SSR、极端尺寸（<=10cm 微雕或 >=120cm 巨物）、古文明公元前文物
  let score = 0;
  if (c.iconic) score += 50;
  if (c.tier === "UR") score += 40;
  else if (c.tier === "SSR") score += 28;
  else if (c.tier === "SR") score += 14;
  if (c.max_dim_cm > 0 && c.max_dim_cm <= 10) score += 18;
  if (c.max_dim_cm >= 120) score += 18;
  if (Number(c.year) < 0) score += 12;
  return { iid: c.iid, tier: c.tier, department: c.department, year: c.year, cm: c.max_dim_cm, clean_en: clean, score };
});

scored.sort((a, b) => b.score - a.score || a.iid - b.iid);
const core1800 = scored.slice(0, 1800);

const outDir = path.resolve("tmp");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "core_1800_for_zh.json"), JSON.stringify(core1800, null, 2), "utf8");
console.log(`Scanned ${all.length} artifacts (${shortened} English titles shortened). Exported top ${core1800.length} curated candidates to tmp/core_1800_for_zh.json.`);
