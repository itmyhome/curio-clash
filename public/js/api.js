// 统一 API 封装 + 24,081 卡静态元数据分片缓存加载器（0 次 Worker 调用即可浏览全量图鉴）
import { getTierAttackBonus } from "./card_combat.js";

export const R2_BASE = "https://pub-e18ef64379f94ee092e74c06a86f19ad.r2.dev/webp";
export const MET_IMG_PREFIX = "https://images.metmuseum.org/CRDImages/";
export const TIERS = ["N", "R", "SR", "SSR", "UR"];

export function resolveImgUrl(iid, imgRef = "") {
  if (!imgRef) return `${R2_BASE}/${iid}.webp`;
  if (imgRef.startsWith("m:")) return `${MET_IMG_PREFIX}${imgRef.slice(2)}`;
  return imgRef;
}

export async function apiPost(path, body = {}) {
  const res = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export async function apiGet(path) {
  const res = await fetch(path, { credentials: "same-origin" });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

let summaryCache = null;
const shardCache = new Map();

export async function getCatalogSummary() {
  if (summaryCache) return summaryCache;
  const res = await fetch("/data/catalog_summary.json");
  summaryCache = await res.json();
  return summaryCache;
}

export async function getMetaShard(shardId) {
  if (shardCache.has(shardId)) return shardCache.get(shardId);
  const name = `meta_${String(shardId).padStart(2, "0")}.json`;
  const res = await fetch(`/data/${name}`);
  const raw = res.ok ? await res.json() : {};
  shardCache.set(shardId, raw);
  return raw;
}

/**
 * 批量从 CDN 静态分片中取出指定 iid 数组的展示卡片信息（不经过 Worker，毫秒级响应）
 */
export async function hydrateClientCards(iids) {
  const summary = await getCatalogSummary();
  const unique = [...new Set(iids.map(Number).filter((x) => Number.isFinite(x) && x >= 0))];
  const shardIds = [...new Set(unique.map((id) => Math.floor(id / 1000)))];
  await Promise.all(shardIds.map((sid) => getMetaShard(sid)));

  const map = new Map();
  for (const iid of unique) {
    const sh = shardCache.get(Math.floor(iid / 1000)) || {};
    const m = sh[String(iid)];
    if (!m) continue;
    const [object_id, short_title, year_display, credit_line, artist_name, deptIdx, tierIdx, iconicBit, dim10, year, flags, imgRef] = m;
    map.set(iid, {
      iid,
      object_id,
      short_title,
      year_display,
      credit_line,
      artist_name,
      department: summary.depts[deptIdx] || "Other",
      dept_idx: deptIdx,
      tier: TIERS[tierIdx] || "N",
      tier_idx: tierIdx,
      iconic: iconicBit === 1,
      max_dim_cm: dim10 / 10,
      year,
      flags,
      img_url: resolveImgUrl(iid, imgRef || ""),
    });
  }
  return map;
}

/**
 * 绑定 3D 鼠标 / 陀螺仪全息闪卡微倾斜与高光跟随交互
 */
export function attachHoloTilt(container) {
  if (!container) return;
  const cards = container.querySelectorAll(".holo-card");
  cards.forEach((card) => {
    card.addEventListener("pointermove", (e) => {
      // 仅对桌面端鼠标开启 3D 倾斜，触屏滚动时禁用以保持 60fps 顺滑体验
      if (e.pointerType !== "mouse") return;
      const rect = card.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      card.style.setProperty("--mx", `${x.toFixed(1)}%`);
      card.style.setProperty("--my", `${y.toFixed(1)}%`);
      const rx = ((y - 50) / 50) * -6;
      const ry = ((x - 50) / 50) * 6;
      card.style.transform = `perspective(700px) rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg) translateY(-2px)`;
    });
    card.addEventListener("pointerleave", () => {
      card.style.transform = "";
    });
  });
}

export const PERK_LABELS = {
  ancient_aura: { icon: "⏳", zh: "古董威压", en: "Ancient Aura" },
  shatter_thorns: { icon: "💥", zh: "易碎反伤", en: "Porcelain Thorns" },
  bronze_echo: { icon: "🛡️", zh: "青铜回响", en: "Bronze Echo" },
  silk_step: { icon: "🍃", zh: "丝路微步", en: "Silk Footwork" },
  imperial_edge: { icon: "⚔️", zh: "镇馆锋芒", en: "Imperial Edge" },
  underdog_spark: { icon: "🐀", zh: "蚁噬巨象", en: "Giant Slayer" },
  patina_ward: { icon: "🧱", zh: "千年包浆", en: "Patina Ward" },
  first_glint: { icon: "⚡", zh: "出土寒光", en: "First Glint" },
};

export const GEAR_LABELS = {
  bubble_wrap: { icon: "🫧", zh: "双层气泡膜", en: "Bubble Wrap" },
  express_tag: { icon: "⚡", zh: "特快优先贴", en: "Express Tag" },
  jewel_loupe: { icon: "🔍", zh: "30倍鉴宝镜", en: "30x Loupe" },
  wood_crate: { icon: "🪵", zh: "加固木架", en: "Wood Frame" },
  silica_gel: { icon: "🧪", zh: "防潮干燥剂", en: "Silica Gel" },
};

export function slabClass(slab) {
  if (!slab || typeof slab !== "object") return "";
  const classes = [];
  if (slab.foil) classes.push("has-slab", `slab-${slab.foil}`);
  if (slab.grade_tier) classes.push(`slab-tier-${slab.grade_tier}`);
  if (Number(slab.star) >= 2) classes.push(`star-lv-${Math.min(3, Number(slab.star))}`);
  return classes.join(" ");
}

export function slabHeaderHtml(slab) {
  if (!slab || typeof slab !== "object") return "";
  const star = Math.max(1, Math.min(3, Number(slab.star) || 1));
  const starStr = star >= 3 ? "★★★" : star === 2 ? "★★☆" : "";
  const hasSlab = Boolean(slab.serial || slab.foil || slab.grade);
  if (!hasSlab && star < 2 && !slab.gear) return "";

  if (hasSlab) {
    const gradeTag = slab.grade_tier === "black_label"
      ? `🏆 BLACK ${slab.grade || "10.0"}`
      : slab.grade_tier === "scarred"
        ? `💀 SCARRED ${slab.grade || "1.0"}`
        : slab.grade
          ? `🥇 GRADE ${slab.grade}`
          : "GRADE 10";
    return `<div class="slab-header ${slab.grade_tier ? `gt-${slab.grade_tier}` : ""}">
      <span>${starStr ? `${starStr} · ` : ""}${gradeTag} · ${slab.label || "MENACE"}</span>
      <span>${slab.serial || "#00001"} · 💀${slab.kills || 0}</span>
    </div>`;
  }

  return `<div class="slab-header gt-restored">
    <span>${starStr || "★☆☆"} · RESTORED</span>
    <span>💀${slab.kills || 0}</span>
  </div>`;
}

/**
 * 渲染卡面上的「灵魂词条 + Oopbuy 打包配件」微型战术标签条
 */
export function cardEnhancementPillsHtml(slab, lang = "zh") {
  if (!slab || typeof slab !== "object") return "";
  const zh = lang === "zh";
  const pills = [];
  const star = Math.max(1, Math.min(3, Number(slab.star) || 1));
  if (star >= 2) {
    pills.push(`<span class="enh-pill star">${"★".repeat(star)} ${star === 3 ? (zh ? "满星" : "MAX") : "2★"}</span>`);
  }
  if (slab.perk && PERK_LABELS[slab.perk]) {
    const p = PERK_LABELS[slab.perk];
    pills.push(`<span class="enh-pill perk">${p.icon} ${zh ? p.zh : p.en}</span>`);
  }
  if (slab.gear && GEAR_LABELS[slab.gear]) {
    const g = GEAR_LABELS[slab.gear];
    pills.push(`<span class="enh-pill gear">${g.icon} ${zh ? g.zh : g.en}</span>`);
  }
  if (!pills.length) return "";
  return `<div class="enh-pill-row">${pills.join("")}</div>`;
}

export function sameSizeAttackLabel(bonus, lang) {
  return lang === "zh" ? `同体型攻击 +${bonus}` : `+${bonus} ATK vs same size`;
}

export function cardCombatHintHtml(card, lang) {
  const bonus = getTierAttackBonus(card.tier);
  if (bonus) {
    const values = Number.isFinite(card.atk) ? ` <small>${card.atk} → ${card.atk + bonus}</small>` : "";
    return `<div class="combat-hint combat-hint-rare">${sameSizeAttackLabel(bonus, lang)}${values}</div>`;
  }
  if (card.tier !== "R" || !(card.max_dim_cm > 0)) return "";
  const size = card.size_cls ?? (card.max_dim_cm < 15 ? 0 : card.max_dim_cm < 60 ? 1 : 2);
  const counters = lang === "zh"
    ? ["掌心 · 克制 10 倍及以上巨物", "中型 · 克制掌心", "巨物 · 克制中型"]
    : ["Palm · counters giants 10× or larger", "Mid-size · counters palm", "Giant · counters mid-size"];
  const hint = counters[size];
  return hint ? `<div class="combat-hint">${hint}</div>` : "";
}

export function boutCombatHintHtml(sim, lang) {
  const labels = [];
  if (sim?.sameSizeAttackA > 0) labels.push(lang === "zh" ? "我方" : "You");
  if (sim?.sameSizeAttackB > 0) labels.push(lang === "zh" ? "对手" : "Opponent");
  if (!labels.length) return "";
  const who = labels.join(lang === "zh" ? "、" : " &amp; ");
  return `<div class="combat-hint combat-hint-rare">${who} · ${sameSizeAttackLabel(sim.sameSizeAttackA || sim.sameSizeAttackB, lang)}</div>`;
}

/**
 * 渲染卡面右下角的「乾隆式朱红藏家鉴藏印章链」浮层
 */
export function cardSealsOverlayHtml(prov) {
  const seals = Array.isArray(prov?.seals) ? prov.seals.filter((s) => s && s.text) : [];
  if (!seals.length) return "";
  return `<div class="card-seals-stack" title="${seals.map((s) => `${s.text} (${s.owner_tag})`).join(" → ")}">
    ${seals.slice(-3).map((s) => {
      const st = s.style || "square_zhu";
      const chars = Array.from(String(s.text || "珍藏")).slice(0, 4).join("");
      return `<span class="red-seal ${st}">${chars}</span>`;
    }).join("")}
  </div>`;
}
