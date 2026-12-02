#!/usr/bin/env python3
"""
build_v1_catalog.py —— 将全量 2.4 万张公有领域卡池编译为 V1.0 双层极省钱结构：
  1. functions/_data/catalog_compact.json ：Worker 内存紧凑列式索引（gzip < 600 KB，0 次 D1 扫描）
  2. public/data/meta_XX.json             ：按 floor(iid / 1000) 切分的静态展示元数据（Cloudflare CDN 永久强缓存）
  3. public/data/catalog_summary.json     ：前端图鉴与统计用的轻量总览（部门表、总卡数、分片列表）

严格复用 clean_phase0.py 的合规过滤/标题清洗与 docs/sim_curio.py 的 v2 面板公式。
"""
import gzip
import json
import math
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "docs"))

import clean_phase0  # noqa: E402

SRC_PATH = "/Users/xiet/project/relic-step0/cards_master_clean.json"
PHASE0_PATH = os.path.join(ROOT, "functions", "_data", "phase0_ready.json")
OUT_COMPACT = os.path.join(ROOT, "functions", "_data", "catalog_compact.json")
OUT_META_DIR = os.path.join(ROOT, "public", "data")
OUT_SUMMARY = os.path.join(OUT_META_DIR, "catalog_summary.json")
MET_IMG_PREFIX = "https://images.metmuseum.org/CRDImages/"

TIER_IDX = {"N": 0, "R": 1, "SR": 2, "SSR": 3, "UR": 4}


def percentile_linear(sorted_vals, pct):
    """与 numpy.percentile(..., method='linear') 完全一致的分位数计算。"""
    n = len(sorted_vals)
    if n == 0:
        return 0.0
    k = (n - 1) * (pct / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return sorted_vals[int(k)]
    return sorted_vals[f] + (sorted_vals[c] - sorted_vals[f]) * (k - f)


def compute_v2_stats(rows):
    """与 docs/sim_curio.py PRESETS['v2'] 逐位等价的纯标准库面板计算。"""
    log_s = [math.log10(float(c["max_dim_cm"])) for c in rows]
    log_a = [math.log10(max(2026 - int(c["year"]), 1)) for c in rows]

    ss = sorted(log_s)
    sa = sorted(log_a)
    s_lo, s_hi = percentile_linear(ss, 1), percentile_linear(ss, 99)
    a_lo, a_hi = percentile_linear(sa, 1), percentile_linear(sa, 99)

    out = []
    for c, ls, la in zip(rows, log_s, log_a):
        s_norm = min(1.0, max(0.0, (ls - s_lo) / (s_hi - s_lo))) if s_hi > s_lo else 0.5
        a_norm = min(1.0, max(0.0, (la - a_lo) / (a_hi - a_lo))) if a_hi > a_lo else 0.5
        hp = int(round(110.0 + 70.0 * s_norm))
        age_pct = float(c.get("age_pct", 0.5))
        atk = int(round(26.0 + 2.0 * age_pct + 1.0 * (2.0 * a_norm - 1.0)))
        crit = (6.0 + 24.0 * (1.0 - s_norm)) / 100.0
        cm = float(c["max_dim_cm"])
        cls_id = 0 if cm < 15.0 else (2 if cm >= 60.0 else 1)
        out.append((hp, atk, crit, cls_id, s_norm, a_norm))
    return out

# 与 functions/api/_battle.js 严格一致的正则（预计算成 flags 位掩码，Worker 无需再跑正则）
WEAPON_RE = re.compile(
    r"\b(swords?|daggers?|dirks?|helmets?|helm|spears?|spearheads?|lances?|axes?|ax|arrowheads?|arrows?|shields?|"
    r"armou?r|cuirass|gauntlets?|knives|knife|maces?|blades?|halberds?|pistols?|guns?|rifles?|muskets?|crossbows?|"
    r"quivers?|tsuba|katana|wakizashi|scabbards?|sabers?|sabres?|rapiers?|scimitars?|poleaxe|glaive|"
    r"warriors?|soldiers?|knights?|battles?|samurai|archers?|horsem[ae]n|cavalry|guards?|hunters?|hunt|hunting)\b",
    re.I,
)
COSTUME_RE = re.compile(
    r"\b(dress|gown|robe|coat|jacket|cloak|shawl|hat|bonnet|cap|shoes?|slippers?|boots?|gloves?|fan|purse|bag|vest|"
    r"waistcoat|kimono|sash|belt|stockings?|corset|bodice|skirt|apron|veil|handkerchief|collar|cuffs?|textile|tapestry|"
    r"embroider\w*|lace|velvet|silk|brocade|sampler|costume|garment|tunic|turban)\b",
    re.I,
)
ANIMAL_RE = re.compile(
    r"\b(cat|cats|lion|lions|tiger|tigers|leopard|panther|horse|horses|dog|dogs|hound|bird|birds|eagle|falcon|owl|"
    r"dragon|dragons|serpent|snake|fish|frog|bull|ox|ram|deer|stag|boar|bear|wolf|monkey|ape|rabbit|hare|duck|goose|"
    r"swan|peacock|phoenix|elephant|camel|goat|sheep|rooster|cock|butterfly|beetle|scarab|turtle|tortoise)\b",
    re.I,
)
FELINE_RE = re.compile(r"\b(cat|cats|kitten|lion|lioness|lions|tiger|tigers|leopard|panther|lynx|cheetah|sphinx)\b", re.I)
VESSEL_RE = re.compile(
    r"\b(vase|bowl|cup|jar|bottle|pitcher|jug|ewer|teapot|vessel|pot|urn|amphora|krater|kylix|dish|plate|goblet|"
    r"chalice|beaker|flask|tankard|tazza|basin|kettle|censer)\b",
    re.I,
)
PORTRAIT_RE = re.compile(
    r"\b(portrait|head|bust|mask|face|self-portrait|man|woman|lady|gentleman|girl|boy|king|queen|emperor|prince|"
    r"princess|general|duke|duchess|lord|countess)\b",
    re.I,
)
GOLD_RE = re.compile(
    r"\b(gold|golden|gilt|ring|earring|earrings|necklace|bracelet|brooch|pendant|crown|diadem|tiara|amulet|jewel|"
    r"gem|cameo|intaglio|medallion|coin|coins|watch|clock|snuffbox)\b",
    re.I,
)
BLADE_RE = re.compile(
    r"\b(sword|swords|dagger|daggers|dirk|knife|knives|blade|blades|katana|wakizashi|rapier|saber|sabre|scimitar|"
    r"halberd|spear|lance|axe|glaive|tsuba)\b",
    re.I,
)

# Flags 位定义（前后端与 Worker 共享常量）
FLAG_FRAGMENT = 1 << 0
FLAG_ANON = 1 << 1
FLAG_FAME_POS = 1 << 2
FLAG_WEAPON = 1 << 3
FLAG_COSTUME = 1 << 4
FLAG_ANIMAL = 1 << 5
FLAG_FELINE = 1 << 6
FLAG_VESSEL = 1 << 7
FLAG_PORTRAIT = 1 << 8
FLAG_GOLD = 1 << 9
FLAG_MUSIC = 1 << 10
FLAG_BLADE = 1 << 11


def playable(c, max_year=1900):
    return (
        bool(c.get("max_dim_cm"))
        and float(c["max_dim_cm"]) > 0
        and c.get("year") is not None
        and int(c["year"]) <= max_year
        and c.get("internal_id") is not None
        and 0 <= int(c["internal_id"]) < 32768
    )


def calc_flags(c):
    title = str(c.get("title") or "")
    short_t = str(c.get("short_title") or "")
    text = f"{title} {short_t}"
    dept = str(c.get("department") or "")
    cls_str = str(c.get("classification") or "")

    f = 0
    if c.get("is_fragment") or "fragment" in title.lower():
        f |= FLAG_FRAGMENT
    if not c.get("artist"):
        f |= FLAG_ANON
    if (c.get("fame") or 0) > 0:
        f |= FLAG_FAME_POS
    if dept == "Arms and Armor" or WEAPON_RE.search(text):
        f |= FLAG_WEAPON
    if dept == "Costume Institute" or cls_str.startswith("Textiles") or COSTUME_RE.search(text):
        f |= FLAG_COSTUME
    if ANIMAL_RE.search(text):
        f |= FLAG_ANIMAL
    if FELINE_RE.search(text):
        f |= FLAG_FELINE
    if VESSEL_RE.search(text):
        f |= FLAG_VESSEL
    if PORTRAIT_RE.search(text):
        f |= FLAG_PORTRAIT
    if GOLD_RE.search(text):
        f |= FLAG_GOLD
    if dept == "Musical Instruments":
        f |= FLAG_MUSIC
    if BLADE_RE.search(text):
        f |= FLAG_BLADE
    return f


def main():
    if not os.path.exists(SRC_PATH):
        raise FileNotFoundError(f"找不到全量卡池文件：{SRC_PATH}")

    print(f"正在读取全量卡池：{SRC_PATH} ...")
    with open(SRC_PATH, "r", encoding="utf-8") as f:
        raw = json.load(f)

    # 读取已确认上传至 R2 的 Phase 0 iid 集合（支持命令行传 --all-on-r2 强制全部走 R2）
    all_on_r2 = "--all-on-r2" in sys.argv
    r2_ready_ids = set()
    if not all_on_r2 and os.path.exists(PHASE0_PATH):
        with open(PHASE0_PATH, "r", encoding="utf-8") as f:
            r2_ready_ids = {int(c["internal_id"]) for c in json.load(f) if c.get("internal_id") is not None}
    print(f"R2 路由模式：{'全量强制走 R2' if all_on_r2 else f'已传 R2 ({len(r2_ready_ids)} 张) 走 R2，其余走公有领域原图兜底'}")

    # 1. 合规过滤 + 可上场过滤 + 按 internal_id 去重升序
    seen_iids = set()
    rows = []
    banned_cnt = 0
    for c in raw:
        if clean_phase0.is_banned(c):
            banned_cnt += 1
            continue
        if not playable(c):
            continue
        iid = int(c["internal_id"])
        if iid in seen_iids:
            continue
        seen_iids.add(iid)
        rows.append(c)

    rows.sort(key=lambda c: int(c["internal_id"]))
    print(f"原始 {len(raw)} 张 -> 剔除敏感/河马 {banned_cnt} 张 -> 有效可上场 {len(rows)} 张")

    # 2. 用与 sim_curio v2 完全一致的纯 Python 公式一次性计算全部 2.4 万张面板
    stats = compute_v2_stats(rows)
    assert len(rows) == len(stats)

    # 3. 部门字典编码
    depts = sorted({str(c.get("department") or "Other") for c in rows})
    dept_to_idx = {d: i for i, d in enumerate(depts)}

    compact_cards = []
    shards = {}
    tier_counts = [0, 0, 0, 0, 0]
    iconic_count = 0

    for c, (hp, atk, crit, cls_id, sn, an) in zip(rows, stats):
        iid = int(c["internal_id"])
        t_idx = TIER_IDX.get(c.get("tier", "N"), 0)
        tier_counts[t_idx] += 1
        ic = 1 if c.get("iconic") else 0
        iconic_count += ic

        dim10 = max(1, int(round(float(c["max_dim_cm"]) * 10)))
        year = int(c["year"])
        crit10 = int(round(float(crit) * 1000))  # 如 18.4% -> 184
        d_idx = dept_to_idx[str(c.get("department") or "Other")]
        sn1000 = int(round(float(sn) * 1000))
        an1000 = int(round(float(an) * 1000))
        flags = calc_flags(c)

        # 紧凑数组：13 个纯整数，极度节省 Worker 打包体积与解析耗时
        compact_cards.append([
            iid,
            t_idx,
            ic,
            int(hp),
            int(atk),
            crit10,
            dim10,
            year,
            int(cls_id),
            d_idx,
            sn1000,
            an1000,
            flags,
        ])

        # 净洗后的展示元数据按 floor(iid / 1000) 写入 CDN 分片
        shard_id = iid // 1000
        short_title = clean_phase0.clean_short_title(c.get("title", ""), c.get("short_title", ""))
        year_disp = str(c.get("year_display") or (f"{abs(year)} BCE" if year < 0 else str(year)))
        credit = str(c.get("credit_line") or "The Metropolitan Museum of Art Open Access")
        artist = str(c.get("artist") or "")
        # 图片路由：已传 R2 的置 ""（走 R2/{iid}.webp）；尚未传 R2 的存去前缀精简原图路径，0 个 404 报错！
        raw_img = str(c.get("img_url") or "")
        if all_on_r2 or iid in r2_ready_ids:
            img_ref = ""
        elif raw_img.startswith(MET_IMG_PREFIX):
            img_ref = "m:" + raw_img[len(MET_IMG_PREFIX):]
        else:
            img_ref = raw_img

        shards.setdefault(shard_id, {})[str(iid)] = [
            int(c.get("object_id") or 0),
            short_title,
            year_disp,
            credit,
            artist,
            d_idx,
            t_idx,
            ic,
            dim10,
            year,
            flags,
            img_ref,
        ]

    # 4. 写 Worker 紧凑索引
    os.makedirs(os.path.dirname(OUT_COMPACT), exist_ok=True)
    compact_payload = {
        "version": 1,
        "count": len(compact_cards),
        "depts": depts,
        "cards": compact_cards,
    }
    raw_bytes = json.dumps(compact_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with open(OUT_COMPACT, "wb") as f:
        f.write(raw_bytes)
    gz_len = len(gzip.compress(raw_bytes, compresslevel=9))
    print(f"已生成 Worker 紧凑索引：{OUT_COMPACT}")
    print(f"  原始体积: {len(raw_bytes)/1024:.1f} KB | gzip 体积: {gz_len/1024:.1f} KB (Cloudflare 免费版上限 3072 KB)")
    print(f"  稀有度分布 N/R/SR/SSR/UR = {tier_counts} | Iconic = {iconic_count}")

    # 5. 写 CDN 静态元数据分片
    os.makedirs(OUT_META_DIR, exist_ok=True)
    # 清理旧分片
    for fn in os.listdir(OUT_META_DIR):
        if fn.startswith("meta_") and fn.endswith(".json"):
            os.remove(os.path.join(OUT_META_DIR, fn))

    shard_ids = sorted(shards.keys())
    max_shard_kb = 0.0
    for sid in shard_ids:
        out_p = os.path.join(OUT_META_DIR, f"meta_{sid:02d}.json")
        b = json.dumps(shards[sid], ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        with open(out_p, "wb") as f:
            f.write(b)
        max_shard_kb = max(max_shard_kb, len(b) / 1024)

    summary = {
        "version": 1,
        "count": len(compact_cards),
        "depts": depts,
        "tier_counts": tier_counts,
        "iconic_count": iconic_count,
        "shards": shard_ids,
    }
    with open(OUT_SUMMARY, "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, separators=(",", ":"))

    print(f"已生成 {len(shard_ids)} 个静态元数据分片（最大单片 {max_shard_kb:.1f} KB）及总览 {OUT_SUMMARY}")


if __name__ == "__main__":
    main()
