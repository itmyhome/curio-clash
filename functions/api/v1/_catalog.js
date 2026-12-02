// V1.0 全量 24,081 卡紧凑静态索引（339 KB gzip 驻留 Worker 内存，0 次 D1 扫描）
// 提供：4KB 位图读写、开箱抽卡（含 40 箱 UR 硬保底 + Near-Miss）、20 本 5 卡微型策展册、
// 10 卡双限展柜校验与智能配队、以及按需水合 CDN 静态元数据分片（public/data/meta_XX.json）。
import compactData from "../../_data/catalog_compact.json";

export const DEFAULT_R2_BASE = "https://pub-e18ef64379f94ee092e74c06a86f19ad.r2.dev/webp";
export const MET_IMG_PREFIX = "https://images.metmuseum.org/CRDImages/";

export function resolveImgUrl(iid, imgRef, r2Base = DEFAULT_R2_BASE) {
  if (!imgRef) return `${r2Base}/${iid}.webp`;
  if (imgRef.startsWith("m:")) return `${MET_IMG_PREFIX}${imgRef.slice(2)}`;
  return imgRef;
}
export const TIERS = ["N", "R", "SR", "SSR", "UR"];
export const BITMAP_BYTES = 4096; // 32,768 bits（预留至 V2.0 新馆藏）

// Flags 位定义（与 scripts/build_v1_catalog.py 严格一致）
export const FLAG_FRAGMENT = 1 << 0;
export const FLAG_ANON = 1 << 1;
export const FLAG_FAME_POS = 1 << 2;
export const FLAG_WEAPON = 1 << 3;
export const FLAG_COSTUME = 1 << 4;
export const FLAG_ANIMAL = 1 << 5;
export const FLAG_FELINE = 1 << 6;
export const FLAG_VESSEL = 1 << 7;
export const FLAG_PORTRAIT = 1 << 8;
export const FLAG_GOLD = 1 << 9;
export const FLAG_MUSIC = 1 << 10;
export const FLAG_BLADE = 1 << 11;

export const DEPTS = compactData.depts;
export const CATALOG_COUNT = compactData.count;

// 公开透明掉率表（免费木箱：4 自由位 + 1 保底 SR+ 位；40 箱 UR 硬保底）
export const CRATE_ODDS = {
  free_slot: { N: 0.48, R: 0.34, SR: 0.13, SSR: 0.04, UR: 0.01 },
  guaranteed_slot: { SR: 0.78, SSR: 0.18, UR: 0.04 },
  ur_hard_pity_crates: 40,
};

// 重复卡分解为修复金粉（Curator Dust）标准
export const DUST_BY_TIER = { N: 15, R: 30, SR: 60, SSR: 120, UR: 250 };

// 解析紧凑数组 -> 与 _battle.js / _bots.js 100% 兼容的战斗卡对象
const CARD_MAP = new Map();
const ALL_CARDS = [];
const BY_TIER = { N: [], R: [], SR: [], SSR: [], UR: [] };
const ICONIC_CARDS = [];

for (const row of compactData.cards) {
  const [iid, tIdx, ic, hp, atk, crit10, dim10, year, sizeCls, dIdx, sn1000, an1000, flags] = row;
  const tier = TIERS[tIdx] || "N";
  const dept = DEPTS[dIdx] || "Other";
  const iconic = ic === 1;
  // 还原与 _battle.js 18 个词条逐卡等价的字段（无需完整标题即可跑 _battle.js）
  const card = {
    internal_id: iid,
    iid,
    tier,
    tier_idx: tIdx,
    iconic,
    hp,
    atk,
    crit: crit10 / 10,
    max_dim_cm: dim10 / 10,
    year,
    size_cls: sizeCls,
    department: dept,
    dept_idx: dIdx,
    s_norm: sn1000 / 1000,
    a_norm: an1000 / 1000,
    flags,
    playable: true,
    is_fragment: Boolean(flags & FLAG_FRAGMENT),
    artist: (flags & FLAG_ANON) ? "" : "Recorded Artist",
    fame: iconic ? 5.0 : ((flags & FLAG_FAME_POS) ? 1.0 : 0),
    title: (flags & FLAG_WEAPON) && dept !== "Arms and Armor" ? "sword" : "",
    short_title: `#${iid}`,
    classification: (flags & FLAG_COSTUME) && dept !== "Costume Institute" ? "Textiles" : "",
  };
  CARD_MAP.set(iid, card);
  ALL_CARDS.push(card);
  BY_TIER[tier].push(card);
  if (iconic) ICONIC_CARDS.push(card);
}

export function getR2Base(env) {
  return (env && env.R2_BASE) || DEFAULT_R2_BASE;
}

export function getCard(iid) {
  return CARD_MAP.get(Number(iid)) || null;
}

export function getAllCards() {
  return ALL_CARDS;
}

// ---------------------------------------------------------------- 4KB (32,768-bit) 位图工具
export function emptyBitmap() {
  return new Uint8Array(BITMAP_BYTES);
}

export function toUint8Array(val) {
  if (!val) return emptyBitmap();
  if (val instanceof Uint8Array) {
    if (val.length === BITMAP_BYTES) return new Uint8Array(val);
    const out = emptyBitmap();
    out.set(val.subarray(0, BITMAP_BYTES));
    return out;
  }
  if (val instanceof ArrayBuffer) return toUint8Array(new Uint8Array(val));
  if (ArrayBuffer.isView(val)) return toUint8Array(new Uint8Array(val.buffer, val.byteOffset, val.byteLength));
  if (Array.isArray(val)) return toUint8Array(new Uint8Array(val));
  if (typeof val === "string") return base64ToBitmap(val);
  return emptyBitmap();
}

export function hasBit(buf, iid) {
  const i = Number(iid);
  if (!Number.isInteger(i) || i < 0 || i >= BITMAP_BYTES * 8) return false;
  return (buf[i >> 3] & (1 << (i & 7))) !== 0;
}

export function setBit(buf, iid) {
  const i = Number(iid);
  if (!Number.isInteger(i) || i < 0 || i >= BITMAP_BYTES * 8) return false;
  const mask = 1 << (i & 7);
  const already = (buf[i >> 3] & mask) !== 0;
  buf[i >> 3] |= mask;
  return !already; // 返回 true 表示本次是新点亮
}

export function clearBit(buf, iid) {
  const i = Number(iid);
  if (!Number.isInteger(i) || i < 0 || i >= BITMAP_BYTES * 8) return false;
  const mask = 1 << (i & 7);
  const had = (buf[i >> 3] & mask) !== 0;
  buf[i >> 3] &= ~mask;
  return had;
}

export function isCardInShowcase(showcase, iid) {
  const target = Number(iid);
  if (!showcase || !Array.isArray(showcase.slots)) return false;
  return showcase.slots.some((slot) => Array.isArray(slot) && slot.map(Number).includes(target));
}

export function countBits(buf) {
  let n = 0;
  for (let i = 0; i < buf.length; i++) {
    let b = buf[i];
    while (b) {
      b &= b - 1;
      n++;
    }
  }
  return n;
}

export function ownedIds(buf) {
  const out = [];
  for (let byteIdx = 0; byteIdx < buf.length; byteIdx++) {
    let b = buf[byteIdx];
    if (!b) continue;
    for (let bit = 0; bit < 8; bit++) {
      if (b & (1 << bit)) {
        const iid = (byteIdx << 3) + bit;
        if (CARD_MAP.has(iid)) out.push(iid);
      }
    }
  }
  return out;
}

export function bitmapToBase64(buf) {
  let bin = "";
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
  return btoa(bin);
}

export function base64ToBitmap(b64) {
  const out = emptyBitmap();
  try {
    const bin = atob(b64);
    const len = Math.min(BITMAP_BYTES, bin.length);
    for (let i = 0; i < len; i++) out[i] = bin.charCodeAt(i);
  } catch {}
  return out;
}

// ---------------------------------------------------------------- 元数据分片水合（零外部网络、零 D1 读）
const SHARD_CACHE = new Map();

async function loadShard(shardId, env, requestUrl) {
  if (SHARD_CACHE.has(shardId)) return SHARD_CACHE.get(shardId);
  const name = `meta_${String(shardId).padStart(2, "0")}.json`;
  let data = null;
  try {
    if (env && typeof env.LOAD_ASSET_JSON === "function") {
      data = await env.LOAD_ASSET_JSON(`/data/${name}`);
    } else if (env && env.ASSETS && requestUrl) {
      const u = new URL(`/data/${name}`, requestUrl);
      const res = await env.ASSETS.fetch(u);
      if (res.ok) data = await res.json();
    }
  } catch (e) {
    console.warn("loadShard failed:", name, e);
  }
  if (data) SHARD_CACHE.set(shardId, data);
  return data || {};
}

/**
 * 为指定的一批 internal_id 补全展示元数据（object_id, short_title, year_display, credit_line, artist, img_url）
 */
export async function hydrateCards(iids, env, requestUrl) {
  const unique = [...new Set(iids.map(Number).filter((id) => CARD_MAP.has(id)))];
  const shardIds = [...new Set(unique.map((id) => Math.floor(id / 1000)))];
  const shardObjs = await Promise.all(shardIds.map((sid) => loadShard(sid, env, requestUrl)));
  const shardById = new Map(shardIds.map((sid, i) => [sid, shardObjs[i]]));
  const r2Base = getR2Base(env);

  const out = new Map();
  for (const iid of unique) {
    const base = CARD_MAP.get(iid);
    const shard = shardById.get(Math.floor(iid / 1000)) || {};
    const m = shard[String(iid)];
    const yearDisp = m ? m[2] : (base.year < 0 ? `${Math.abs(base.year)} BCE` : String(base.year));
    const imgRef = m && m.length > 11 ? m[11] : "";
    out.set(iid, {
      ...base,
      object_id: m ? m[0] : 0,
      short_title: m ? m[1] : `Artifact #${iid}`,
      year_display: yearDisp,
      credit_line: m ? m[3] : "The Metropolitan Museum of Art Open Access",
      artist_name: m ? m[4] : "",
      img_url: resolveImgUrl(iid, imgRef, r2Base),
    });
  }
  return out;
}

export function toPublicCardObj(c, extra = {}) {
  return {
    iid: c.iid,
    object_id: c.object_id || 0,
    short_title: c.short_title,
    year_display: c.year_display,
    year: c.year,
    department: c.department,
    max_dim_cm: c.max_dim_cm,
    size_cls: c.size_cls,
    credit_line: c.credit_line,
    artist_name: c.artist_name || "",
    img_url: c.img_url,
    ...extra,
  };
}

export function toRevealCardObj(c, slab = null, provenance = null) {
  return {
    ...toPublicCardObj(c),
    hp: c.hp,
    atk: c.atk,
    crit: c.crit,
    tier: c.tier,
    iconic: c.iconic,
    fame: c.fame,
    slab: slab || null,
    provenance: provenance || null,
  };
}

// ---------------------------------------------------------------- V2.0 主题分馆定向开箱池（全覆盖 18 大分馆，告别 1/24,081 海底捞针）
export const CRATE_POOLS = [
  {
    id: "all",
    icon: "🏛️",
    name: "Grand Museum Mix",
    name_zh: "全馆综合箱",
    desc: "All 24,081 Met artifacts across 18 wings",
    desc_zh: "全库 24,081 件藏品 · 18 大分馆混合",
    test: () => true,
  },
  {
    id: "armory",
    icon: "⚔️",
    name: "Armory & Blades",
    name_zh: "兵器甲胄专箱",
    desc: "Arms, armor, swords & battle relics (~1.1k)",
    desc_zh: "刀剑甲胄与冷兵器精选（仅 1,101 件 · 同名升星率 ×22）",
    test: (c) => c.department === "Arms and Armor" || Boolean(c.flags & FLAG_WEAPON),
  },
  {
    id: "egypt",
    icon: "🏺",
    name: "Nile & Cradle",
    name_zh: "古埃及与美索不达米亚",
    desc: "Egyptian Art & Ancient West Asian Art",
    desc_zh: "古埃及艺术 + 古代西亚文明（专出公元前老祖与猫神）",
    test: (c) => c.department === "Egyptian Art" || c.department === "Ancient West Asian Art",
  },
  {
    id: "silk_road",
    icon: "🐉",
    name: "Silk Road Vault",
    name_zh: "东方丝路专箱",
    desc: "Asian Art & Islamic Art masterpieces",
    desc_zh: "亚洲艺术 + 伊斯兰艺术（瓷器、浮世绘、玉器与细密画）",
    test: (c) => c.department === "Asian Art" || c.department === "Islamic Art",
  },
  {
    id: "europe_art",
    icon: "🖼️",
    name: "European Masters",
    name_zh: "欧洲名画与中世纪",
    desc: "European Paintings, Sculpture, Medieval & Cloisters",
    desc_zh: "欧洲绘画、雕塑、中世纪与修道院艺术大师珍品",
    test: (c) =>
      c.department === "European Paintings" ||
      c.department === "European Sculpture and Decorative Arts" ||
      c.department === "Medieval Art" ||
      c.department === "The Cloisters",
  },
  {
    id: "greco_roman",
    icon: "🏛️",
    name: "Marble & Myth",
    name_zh: "希腊罗马古典专箱",
    desc: "Greek and Roman Art (~1.8k classics)",
    desc_zh: "希腊与罗马艺术部精选（1,831 件雕塑、红绘陶与古币）",
    test: (c) => c.department === "Greek and Roman Art",
  },
  {
    id: "music_photo",
    icon: "🎻",
    name: "Stage, Lens & Silk",
    name_zh: "乐器·暗房·复古时尚",
    desc: "Musical Instruments, Photographs & Costume Institute",
    desc_zh: "乐器部、维多利亚摄影暗房与复古高定时装馆",
    test: (c) =>
      c.department === "Musical Instruments" ||
      c.department === "Photographs" ||
      c.department === "Costume Institute",
  },
  {
    id: "americana_prints",
    icon: "📜",
    name: "Prints & Americana",
    name_zh: "版画手稿与美洲馆",
    desc: "Drawings & Prints, American Wing, Lehman & Libraries",
    desc_zh: "素描版画、美洲馆、雷曼藏品与珍本古籍馆",
    test: (c) =>
      c.department === "The American Wing" ||
      c.department === "Drawings and Prints" ||
      c.department === "Robert Lehman Collection" ||
      c.department === "The Libraries" ||
      c.department === "Modern and Contemporary Art",
  },
];

const CRATE_POOL_MAP = new Map();
for (const def of CRATE_POOLS) {
  const cards = def.id === "all" ? ALL_CARDS : ALL_CARDS.filter(def.test);
  const byTier = { N: [], R: [], SR: [], SSR: [], UR: [] };
  for (const c of cards) byTier[c.tier].push(c);
  CRATE_POOL_MAP.set(def.id, { ...def, cards, byTier, total: cards.length, urCount: byTier.UR.length });
}

export function getCratePool(poolId) {
  return CRATE_POOL_MAP.get(String(poolId || "all")) || CRATE_POOL_MAP.get("all");
}

export function buildCratePoolsSummary(ownedCards, wishlist = []) {
  const wishCards = (Array.isArray(wishlist) ? wishlist : [])
    .map((id) => CARD_MAP.get(Number(id)))
    .filter(Boolean);
  return CRATE_POOLS.map((def) => {
    const p = CRATE_POOL_MAP.get(def.id);
    const ownedInPool = def.id === "all" ? ownedCards.length : ownedCards.filter(def.test).length;
    const wishHits = def.id === "all" ? wishCards.length : wishCards.filter(def.test).length;
    return {
      id: p.id,
      icon: p.icon,
      name: p.name,
      name_zh: p.name_zh,
      desc: p.desc,
      desc_zh: p.desc_zh,
      total: p.total,
      ur_count: p.urCount,
      owned: ownedInPool,
      wishlist_hits: wishHits,
    };
  });
}

// ---------------------------------------------------------------- 开箱抽卡引擎（含 40 箱 UR 硬保底 + V2.0 分馆定向池）
function pickTier(weights, rand) {
  let r = rand();
  for (const [tier, w] of Object.entries(weights)) {
    r -= w;
    if (r <= 0) return tier;
  }
  return Object.keys(weights)[0];
}

export function rollCrate(pityUr, rand = Math.random, isMahogany = false, poolId = "all") {
  const pool = getCratePool(poolId);
  const picked = [];
  const used = new Set();
  const forceUr = pityUr + 1 >= CRATE_ODDS.ur_hard_pity_crates;

  const drawFromTier = (tier) => {
    const arr = pool.byTier[tier]?.length ? pool.byTier[tier] : (BY_TIER[tier]?.length ? BY_TIER[tier] : ALL_CARDS);
    for (let k = 0; k < 25; k++) {
      const c = arr[Math.floor(rand() * arr.length)];
      if (!used.has(c.iid)) {
        used.add(c.iid);
        return c;
      }
    }
    return arr[0];
  };

  // 前 4 张自由位
  for (let i = 0; i < 4; i++) {
    const t = pickTier(CRATE_ODDS.free_slot, rand);
    picked.push(drawFromTier(t));
  }
  // 第 5 张保底位：普通箱 SR+，红木箱 SSR+，达到 40 箱硬保底必出 UR
  let slot5Tier;
  if (forceUr) slot5Tier = "UR";
  else if (isMahogany) slot5Tier = rand() < 0.15 ? "UR" : "SSR";
  else slot5Tier = pickTier(CRATE_ODDS.guaranteed_slot, rand);
  picked.push(drawFromTier(slot5Tier));

  const gotUr = picked.some((c) => c.tier === "UR");
  const nextPity = gotUr ? 0 : pityUr + 1;
  const maxTierIdx = Math.max(...picked.map((c) => c.tier_idx));
  // Near-Miss 动画信号：开出 SSR/UR 时触发木箱透光二次跃升
  const nearMiss = maxTierIdx >= 3;
  return { cards: picked, nextPity, gotUr, maxTierIdx, nearMiss, poolId: pool.id };
}

// ---------------------------------------------------------------- 20 本「5 卡微型主题策展册」
export const EXHIBITS = [
  { id: 0, code: "pocket_assassins", name: "Pocket Assassins", name_zh: "掌心暗器", desc: "Any 5 artifacts under 5 cm", desc_zh: "任意 5 件小于 5 cm 的袖珍藏品", test: (c) => c.max_dim_cm < 5 },
  { id: 1, code: "older_than_rome", name: "Older Than Rome", name_zh: "早于罗马建城", desc: "Any 5 artifacts from 500 BCE or earlier", desc_zh: "任意 5 件公元前 500 年前的上古文物", test: (c) => c.year <= -500 },
  { id: 2, code: "feline_curator", name: "Cat Curator", name_zh: "猫派馆长", desc: "Any 5 cats, lions, tigers, or sphinxes", desc_zh: "任意 5 件猫科 / 狮 / 虎 / 斯芬克斯藏品", test: (c) => !!(c.flags & FLAG_FELINE) },
  { id: 3, code: "giants_hall", name: "Heavy Lifters", name_zh: "展厅巨兽", desc: "Any 5 giant artifacts 150 cm or larger", desc_zh: "任意 5 件 ≥150 cm 的庞然大物", test: (c) => c.max_dim_cm >= 150 },
  { id: 4, code: "armory_rack", name: "Medieval Metal", name_zh: "冷兵器架", desc: "Any 5 weapons, blades, or armor", desc_zh: "任意 5 件武器、刀剑或盔甲", test: (c) => !!(c.flags & FLAG_WEAPON) },
  { id: 5, code: "fragile_pots", name: "Shatter Waiting to Happen", name_zh: "易碎瓷陶", desc: "Any 5 vases, bowls, cups, or jars", desc_zh: "任意 5 件花瓶、陶碗、酒杯或陶罐", test: (c) => !!(c.flags & FLAG_VESSEL) },
  { id: 6, code: "midnight_orchestra", name: "Midnight Orchestra", name_zh: "午夜乐团", desc: "Any 5 musical instruments", desc_zh: "任意 5 件乐器部藏品", test: (c) => !!(c.flags & FLAG_MUSIC) },
  { id: 7, code: "gold_vault", name: "Gilded Vault", name_zh: "镀金秘库", desc: "Any 5 gold pieces, rings, crowns, or gems", desc_zh: "任意 5 件金器、戒指、珠宝或钱币", test: (c) => !!(c.flags & FLAG_GOLD) },
  { id: 8, code: "night_zoo", name: "After-Hours Zoo", name_zh: "闭馆动物园", desc: "Any 5 animal-themed artifacts", desc_zh: "任意 5 件动物题材藏品", test: (c) => !!(c.flags & FLAG_ANIMAL) },
  { id: 9, code: "staring_contest", name: "Staring Contest", name_zh: "肖像凝视", desc: "Any 5 portraits, busts, or masks", desc_zh: "任意 5 件肖像、胸像或面具", test: (c) => !!(c.flags & FLAG_PORTRAIT) },
  { id: 10, code: "fragment_club", name: "Broken Before Arrival", name_zh: "残片俱乐部", desc: "Any 5 artifact fragments", desc_zh: "任意 5 件历史残片藏品", test: (c) => !!(c.flags & FLAG_FRAGMENT) },
  { id: 11, code: "unknown_masters", name: "Anonymous Legends", name_zh: "无名工匠", desc: "Any 5 pieces by unrecorded makers", desc_zh: "任意 5 件未留署名的无名匠人之作", test: (c) => !!(c.flags & FLAG_ANON) },
  { id: 12, code: "victorian_lens", name: "Victorian Darkroom", name_zh: "维多利亚暗房", desc: "Any 5 Photographs from the 1800s", desc_zh: "任意 5 件 19 世纪摄影部照片", test: (c) => c.department === "Photographs" },
  { id: 13, code: "egypt_sand", name: "Sands of the Nile", name_zh: "尼罗河沙尘", desc: "Any 5 Egyptian Art artifacts", desc_zh: "任意 5 件古埃及艺术部藏品", test: (c) => c.department === "Egyptian Art" },
  { id: 14, code: "silk_road", name: "Silk Road Caravan", name_zh: "丝路商队", desc: "Any 5 Asian Art or Islamic Art pieces", desc_zh: "任意 5 件亚洲艺术或伊斯兰艺术藏品", test: (c) => c.department === "Asian Art" || c.department === "Islamic Art" },
  { id: 15, code: "euro_canvas", name: "Old Master Frames", name_zh: "欧洲画廊", desc: "Any 5 European Paintings", desc_zh: "任意 5 件欧洲绘画部油画", test: (c) => c.department === "European Paintings" },
  { id: 16, code: "runway_archive", name: "Vintage Runway", name_zh: "复古时装周", desc: "Any 5 Costume or Textile pieces", desc_zh: "任意 5 件服饰或织物藏品", test: (c) => !!(c.flags & FLAG_COSTUME) },
  { id: 17, code: "greek_roman", name: "Marble & Myth", name_zh: "古典大理石", desc: "Any 5 Greek and Roman Art pieces", desc_zh: "任意 5 件希腊与罗马艺术藏品", test: (c) => c.department === "Greek and Roman Art" },
  { id: 18, code: "cold_blades", name: "Sharp Edges", name_zh: "寒光利刃", desc: "Any 5 swords, daggers, knives, or spears", desc_zh: "任意 5 件刀剑、匕首或长矛", test: (c) => !!(c.flags & FLAG_BLADE) },
  { id: 19, code: "star_gallery", name: "Iconic Wing", name_zh: "镇馆明星厅", desc: "Any 5 Iconic or SSR/UR masterpieces", desc_zh: "任意 5 件镇馆名作或 SSR/UR 珍品", test: (c) => c.iconic || c.tier_idx >= 3 },
];

export function computeExhibitProgress(ownedCardList, claimedMask) {
  return EXHIBITS.map((ex) => {
    const matched = [];
    for (const c of ownedCardList) {
      if (ex.test(c)) {
        matched.push(c.iid);
        if (matched.length >= 5) break;
      }
    }
    const claimed = (claimedMask & (1 << ex.id)) !== 0;
    return {
      id: ex.id,
      code: ex.code,
      name: ex.name,
      name_zh: ex.name_zh,
      desc: ex.desc,
      desc_zh: ex.desc_zh,
      count: matched.length,
      target: 5,
      sample_iids: matched,
      claimed,
      can_claim: matched.length >= 5 && !claimed,
      can_snipe: matched.length === 4 && !claimed,
    };
  });
}

/**
 * 为处于 4/5 临门一脚的微型策展册生成 3 张确定性明牌补缺候选（严格仅限 N/R/SR 且未拥有）
 */
export function pickExhibitSnipeCandidates(exhibitId, bitmap, seedStr) {
  const ex = EXHIBITS[exhibitId];
  if (!ex) return [];
  const pool = ALL_CARDS.filter(
    (c) => !hasBit(bitmap, c.iid) && c.tier_idx <= 2 && ex.test(c)
  );
  // 若该册本身要求高罕（如第 19 本），退回允许 SR
  const usePool = pool.length >= 3 ? pool : ALL_CARDS.filter((c) => !hasBit(bitmap, c.iid) && ex.test(c));
  if (!usePool.length) return [];
  // 用确定性哈希选出 3 张（同一天对同一玩家展示稳定 3 选 1，不靠刷新刷池）
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const picked = [];
  const used = new Set();
  for (let k = 0; k < Math.min(3, usePool.length); k++) {
    h = Math.imul(h ^ (h >>> 13), 1597334677);
    let idx = Math.abs(h) % usePool.length;
    while (used.has(idx)) idx = (idx + 1) % usePool.length;
    used.add(idx);
    picked.push(usePool[idx]);
  }
  return picked;
}

// ---------------------------------------------------------------- 10 卡出战展柜配额校验与智能配队
export const SHOWCASE_SIZE = 10;
// 每类稀有度出战上限（总数 10 张，直观杜绝全金卡堆砌或全白卡单调套路）
export const SHOWCASE_TIER_CAPS = {
  UR: 2,
  SSR: 2,
  SR: 4,
  R: 5,
  N: 5,
};
const TIER_ORDER = ["UR", "SSR", "SR", "R", "N"];

/**
 * 校验 10 张出战展柜是否全部已拥有、无重复，且满足各稀有度上限。
 * @param {number[]} iids 展柜藏品 ID 列表
 * @param {Uint8Array} bitmap 玩家藏品位图
 * @returns {{ ok: boolean, error?: string, tierCounts?: Record<string, number> }}
 */
export function validateShowcase(iids, bitmap) {
  if (!Array.isArray(iids) || iids.length !== SHOWCASE_SIZE) {
    return { ok: false, error: "Showcase must contain exactly 10 artifacts" };
  }
  const unique = new Set(iids.map(Number));
  if (unique.size !== SHOWCASE_SIZE) {
    return { ok: false, error: "Duplicate artifacts in showcase" };
  }
  const tierCounts = { UR: 0, SSR: 0, SR: 0, R: 0, N: 0 };
  for (const iid of unique) {
    const c = CARD_MAP.get(iid);
    if (!c) return { ok: false, error: `Unknown artifact #${iid}` };
    if (!hasBit(bitmap, iid)) return { ok: false, error: `Artifact #${iid} is not in your collection` };
    if (tierCounts[c.tier] !== undefined) tierCounts[c.tier]++;
  }
  for (const tier of TIER_ORDER) {
    const cap = SHOWCASE_TIER_CAPS[tier];
    if (tierCounts[tier] > cap) {
      return {
        ok: false,
        error: `${tier} cap exceeded: max ${cap} per showcase (currently ${tierCounts[tier]})`,
      };
    }
  }
  return { ok: true, tierCounts };
}

/**
 * 从玩家已收集的图鉴中自动智能搭配一套合法且兼顾三体型平衡的 10 卡出战展柜。
 * 严格遵循 SHOWCASE_TIER_CAPS（UR≤2, SSR≤2, SR≤4, R≤5, N≤5）。
 */
export function autoBuildShowcase(ownedCards) {
  if (!Array.isArray(ownedCards) || ownedCards.length < SHOWCASE_SIZE) return null;
  const chosen = [];
  const used = new Set();
  const tierCounts = { UR: 0, SSR: 0, SR: 0, R: 0, N: 0 };

  const add = (c) => {
    if (!c || used.has(c.iid) || chosen.length >= SHOWCASE_SIZE) return false;
    const cap = SHOWCASE_TIER_CAPS[c.tier];
    if (cap === undefined || tierCounts[c.tier] >= cap) return false;
    used.add(c.iid);
    tierCounts[c.tier]++;
    chosen.push(c);
    return true;
  };

  // 1. 先挑高稀有度（UR / SSR，优先镇馆名作并尽量覆盖三体型）
  const highs = ownedCards
    .filter((c) => c.tier_idx >= 3)
    .sort((a, b) => b.tier_idx - a.tier_idx || (b.iconic ? 1 : 0) - (a.iconic ? 1 : 0));
  for (const cls of [0, 2, 1]) {
    const match = highs.find((c) => c.size_cls === cls && !used.has(c.iid) && tierCounts[c.tier] < SHOWCASE_TIER_CAPS[c.tier]);
    if (match) add(match);
  }
  for (const c of highs) add(c);

  // 2. 其余位置按三体型轮询从 SR / R / N 中补齐（每体型内按稀有度由高到低挑选）
  const rest = ownedCards
    .filter((c) => c.tier_idx < 3 && !used.has(c.iid))
    .sort((a, b) => b.tier_idx - a.tier_idx || (b.iconic ? 1 : 0) - (a.iconic ? 1 : 0));
  const byCls = [0, 1, 2].map((k) => rest.filter((c) => c.size_cls === k));
  let guard = 0;
  while (chosen.length < SHOWCASE_SIZE && guard < 120) {
    const bucket = byCls[guard % 3];
    while (bucket.length) {
      const cand = bucket.shift();
      if (add(cand)) break;
    }
    guard++;
  }

  // 3. 兜底扫描剩余任何可合法加入的藏品
  for (const c of rest) {
    if (chosen.length >= SHOWCASE_SIZE) break;
    add(c);
  }
  if (chosen.length !== SHOWCASE_SIZE) return null;
  return chosen.map((c) => c.iid);
}

// 为 Bot 生成一套带真实体量反差与名作比例的 5 张手牌
export function drawBotHandV1(excludeSet, rand = Math.random) {
  const hand = [];
  const weights = { N: 0.35, R: 0.30, SR: 0.20, SSR: 0.11, UR: 0.04 };
  for (let i = 0; i < 5; i++) {
    let picked = null;
    for (let k = 0; k < 30; k++) {
      let pool;
      if (i === 0 && rand() < 0.35 && ICONIC_CARDS.length) {
        pool = ICONIC_CARDS;
      } else {
        const t = pickTier(weights, rand);
        pool = BY_TIER[t]?.length ? BY_TIER[t] : ALL_CARDS;
      }
      const cand = pool[Math.floor(rand() * pool.length)];
      if (!excludeSet.has(cand.iid)) {
        picked = cand;
        break;
      }
    }
    if (!picked) picked = ALL_CARDS[Math.floor(rand() * ALL_CARDS.length)];
    excludeSet.add(picked.iid);
    hand.push(picked);
  }
  return hand;
}

// ---------------------------------------------------------------- V2.0：18 座大都会分馆博物馆 + 5,000 年文明时间轴 + 563 镇馆名录
export const ERA_DEFS = [
  { id: 0, code: "ancient_bce", icon: "🏺", name: "Ancient BCE", name_zh: "上古纪元 (公元前)", range: "< 0", test: (y) => y < 0 },
  { id: 1, code: "imperial", icon: "🏛️", name: "Classical & Imperial", name_zh: "古典帝国 (0–999)", range: "0 – 999", test: (y) => y >= 0 && y < 1000 },
  { id: 2, code: "medieval", icon: "⚔️", name: "Medieval & Renaissance", name_zh: "中世纪与文艺复兴 (1000–1599)", range: "1000 – 1599", test: (y) => y >= 1000 && y < 1600 },
  { id: 3, code: "enlightenment", icon: "🖼️", name: "Baroque & Enlightenment", name_zh: "古典与启蒙 (1600–1849)", range: "1600 – 1849", test: (y) => y >= 1600 && y < 1850 },
  { id: 4, code: "modern", icon: "📷", name: "Industrial & Modern", name_zh: "近代黄金时代 (1850+)", range: "1850+", test: (y) => y >= 1850 },
];

export function getCardEraIndex(year) {
  const y = Number(year) || 0;
  if (y < 0) return 0;
  if (y < 1000) return 1;
  if (y < 1600) return 2;
  if (y < 1850) return 3;
  return 4;
}

const ERA_TOTALS = [0, 0, 0, 0, 0];
const DEPT_TOTALS = new Map();
const DEPT_UR_TOTALS = new Map();
for (const c of ALL_CARDS) {
  ERA_TOTALS[getCardEraIndex(c.year)]++;
  DEPT_TOTALS.set(c.department, (DEPT_TOTALS.get(c.department) || 0) + 1);
  if (c.tier === "UR" || c.iconic) {
    DEPT_UR_TOTALS.set(c.department, (DEPT_UR_TOTALS.get(c.department) || 0) + 1);
  }
}

export const HALL_REWARDS = [
  { level: 1, chips_bonus: 5, dust: 40, free_crates: 0, mahogany_crates: 0, label_zh: "+40 金粉 · 筹码光环 +5", label_en: "+40 Dust · +5 Chips Aura" },
  { level: 2, chips_bonus: 10, dust: 0, free_crates: 1, mahogany_crates: 0, label_zh: "+1 免费木箱 · 筹码光环 +10", label_en: "+1 Free Crate · +10 Chips Aura" },
  { level: 3, chips_bonus: 18, dust: 60, free_crates: 0, mahogany_crates: 1, label_zh: "+1 红木箱 & +60 金粉 · 光环 +18", label_en: "+1 Mahogany & +60 Dust · +18 Aura" },
  { level: 4, chips_bonus: 28, dust: 140, free_crates: 0, mahogany_crates: 1, label_zh: "+1 红木箱 & +140 金粉 · 光环 +28", label_en: "+1 Mahogany & +140 Dust · +28 Aura" },
  { level: 5, chips_bonus: 40, dust: 250, free_crates: 0, mahogany_crates: 2, label_zh: "+2 红木箱 & +250 金粉 · 宗师光环 +40", label_en: "+2 Mahogany & +250 Dust · +40 Aura" },
];

const DEPT_META = {
  "Asian Art": { icon: "🐉", pool: "silk_road" },
  "The American Wing": { icon: "🦅", pool: "americana_prints" },
  "Ancient West Asian Art": { icon: "🦁", pool: "egypt" },
  "European Sculpture and Decorative Arts": { icon: "🗿", pool: "europe_art" },
  "Islamic Art": { icon: "🕌", pool: "silk_road" },
  "Drawings and Prints": { icon: "🖋️", pool: "americana_prints" },
  "Medieval Art": { icon: "🛡️", pool: "europe_art" },
  "Egyptian Art": { icon: "🏺", pool: "egypt" },
  "Greek and Roman Art": { icon: "🏛️", pool: "greco_roman" },
  "Photographs": { icon: "📷", pool: "music_photo" },
  "European Paintings": { icon: "🖼️", pool: "europe_art" },
  "Musical Instruments": { icon: "🎻", pool: "music_photo" },
  "Robert Lehman Collection": { icon: "👑", pool: "americana_prints" },
  "The Cloisters": { icon: "⛪", pool: "europe_art" },
  "Arms and Armor": { icon: "⚔️", pool: "armory" },
  "Costume Institute": { icon: "👘", pool: "music_photo" },
  "The Libraries": { icon: "📖", pool: "americana_prints" },
  "Modern and Contemporary Art": { icon: "🎨", pool: "americana_prints" },
};

function hallThresholdsForTotal(total) {
  if (total <= 10) return [1, 2, 3, Math.max(3, total), Math.max(3, total)];
  if (total <= 200) return [2, 5, 12, 25, 50];
  if (total <= 700) return [3, 8, 20, 45, 90];
  return [3, 10, 25, 60, 120];
}

/**
 * 计算 18 座大都会分馆的收集进度、声望等级、筹码光环与可领取里程碑
 */
export function computeMuseumHalls(ownedCardList, hallsClaimed = {}) {
  const counts = new Map();
  for (const c of ownedCardList) {
    counts.set(c.department, (counts.get(c.department) || 0) + 1);
  }
  const halls = [];
  for (const dept of DEPTS) {
    const total = DEPT_TOTALS.get(dept) || 0;
    if (!total) continue;
    const owned = counts.get(dept) || 0;
    const thresholds = hallThresholdsForTotal(total);
    let level = 0;
    for (let i = 0; i < thresholds.length; i++) {
      if (owned >= thresholds[i]) level = i + 1;
    }
    const claimedLevel = Math.max(0, Math.min(5, Number(hallsClaimed?.[dept]) || 0));
    const nextRewardLevel = claimedLevel < level ? claimedLevel + 1 : null;
    const nextGoal = level < 5 ? thresholds[level] : thresholds[4];
    const auraChips = level > 0 ? HALL_REWARDS[level - 1].chips_bonus : 0;
    const meta = DEPT_META[dept] || { icon: "🏛️", pool: "all" };
    halls.push({
      dept,
      icon: meta.icon,
      pool_id: meta.pool,
      owned,
      total,
      star_total: DEPT_UR_TOTALS.get(dept) || 0,
      level,
      claimed_level: claimedLevel,
      can_claim: nextRewardLevel !== null,
      next_claim_level: nextRewardLevel,
      next_claim_reward: nextRewardLevel ? HALL_REWARDS[nextRewardLevel - 1] : null,
      thresholds,
      next_goal: nextGoal,
      aura_chips: auraChips,
    });
  }
  // 按可领奖 > 藏品数降序排列，方便玩家一眼看到进度
  halls.sort((a, b) => (b.can_claim ? 1 : 0) - (a.can_claim ? 1 : 0) || b.owned - a.owned || b.total - a.total);
  return halls;
}

export function computeEraTimeline(ownedCardList) {
  const counts = [0, 0, 0, 0, 0];
  for (const c of ownedCardList) {
    counts[getCardEraIndex(c.year)]++;
  }
  return ERA_DEFS.map((e, idx) => ({
    ...e,
    owned: counts[idx],
    total: ERA_TOTALS[idx],
    pct: ERA_TOTALS[idx] ? Math.min(100, Math.round((counts[idx] / ERA_TOTALS[idx]) * 1000) / 10) : 0,
  }));
}

export function getIconicCatalogIds() {
  return ICONIC_CARDS.map((c) => c.iid);
}

export function getUrCatalogIds() {
  return BY_TIER.UR.map((c) => c.iid);
}
