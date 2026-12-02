#!/usr/bin/env python3
"""
sim_curio.py —— 验证《CURIO CLASH》战斗规则（只依赖 numpy）

两套规则（--preset 选择）：
  v1  总案 v1 原文：ATK = 85% 全局绝对年份 + 15% 馆内资历；克制环只有「钻缝修脚」一条专门机制。
      已证实不可行：年代压倒一切（1850 年后对公元前胜率约 4%），三边克制无法同时 62–64%。
  v2  修订版（默认）：
      ① ATK 以馆内资历 age_pct 为主，全局绝对年份只做 ±abs_pts 点小修正（修照片 > 陶罐的倒挂）。
      ② 克制环的每一条边都有一条专门规则，强度单独可调：
         巨物 ← 中型：【厚重压制 Heavy Bulk】   中型打巨物，伤害 × (1 − giant_dr)
         中型 → 掌心：【稳准拍碎 Steady Swat】  中型打掌心，伤害 × (1 + mid_bonus)
         掌心 → 巨物：【钻缝修脚 Ankle-Breaker】掌心件对上 ≥ ab_ratio 倍的巨物：
             闪避 ab_dodge_min–ab_dodge_max（10 倍→下限，100 倍及以上→上限，按 log 线性）
             暴击率 + ab_crit_bonus，暴击额外造成巨物最大生命 ab_true_pct 的真伤（真伤不吃其他倍率）
             闪避和真伤再整体乘 ab_scale（1 = 总案原文 22–40% / 10%）
      ③ 同归于尽率也用规则控制：【抢先一步 First Strike】每回合有 init_p 概率由尺寸较小的一方先出手，
         先手打倒对方则对方本回合不能还手；其余情况仍同时出手。init_p=0 即总案原文的完全同时结算。
         （ATK 收窄后双方伤害接近，完全同时结算会让同归率涨到 35%+，所以需要这条规则。）
      三条边互不干扰（每条边只涉及两档体型），所以 --search 会对每组基础数值
      先二分 init_p 让同归率 = 20%，再分别二分 giant_dr / mid_bonus / ab_scale 让三边都落在 63%（交替两轮），
      最后看年代/尺寸十分位是否在 30–70%。

通用：
  HP   由物理尺寸主导（尺寸取 log10 后按 1%/99% 分位归一化；曲线指数 hp_gamma）
  CRIT 与尺寸负相关
  稀有度：HP、ATK 都乘 (1 + rarity_cap × tier/4)；v1 为 UR 最多 +8%，v2 为 0（稀有度纯外观）
  体型三档：掌心件 < palm_max_cm ≤ 中型 < giant_min_cm ≤ 巨物
  结算：同回合同时出手；双倒地比残血（超杀更浅者胜），完全相等抛硬币；15 回合未分胜负比剩余血量百分比

用法：
  python3 sim_curio.py --cards phase0_ready.json                 # v2 默认数值体检
  python3 sim_curio.py --cards phase0_ready.json --preset v1     # 总案 v1 原文数值体检
  python3 sim_curio.py --cards phase0_ready.json --search        # v2：搜基础数值 + 自动校准三条克制规则
  python3 sim_curio.py --cards cards_master.json --search        # 全量卡池（relic-step0/export_cards_master_v2.py 的输出）
"""
import argparse
import itertools
import json

import numpy as np

COMMON = dict(
    crit_min=6, crit_max=42,
    rarity_cap=0.08,
    ab_ratio=10.0, ab_crit_bonus=0.15,
    rounds=15, now_year=2026,
)
PRESETS = {
    "v1": dict(COMMON,
               hp_min=88, hp_max=238, hp_gamma=1.0,
               atk_mode="abs", atk_min=18, atk_max=38, w_abs=0.85, abs_pts=0.0,
               palm_max_cm=15.0, giant_min_cm=100.0,
               giant_dr=0.0, mid_bonus=0.0, init_p=0.0,
               ab_dodge_min=0.22, ab_dodge_max=0.40, ab_true_pct=0.10, ab_scale=1.0),
    # v2 默认值（2026-11-18）：基础数值在 phase0_ready.json（807 张）、cards_master.json（24,991 张）
    # 和清洗后的 cards_master_clean.json（24,081 张，含河马剔除）上都全部达标。
    # 四个规则强度按“每个 Bout 都挂展台词条”校准（sim_exhibits.py --calibrate 第②步），因为第 3 局起每场都有词条；
    # 词条修正（先手改概率、G1 改比较型、D1/D3 扩面）后，无词条体检（=新手前 2 局）也六项全部达标。
    # 改卡池或词条后：先用本脚本 --search 选基础数值，再用 sim_exhibits.py --calibrate 定四个规则强度。
    "v2": dict(COMMON,
               hp_min=110, hp_max=180, hp_gamma=1.0,
               atk_mode="tenure", atk_min=26, atk_max=28, w_abs=0.0, abs_pts=1.0,
               crit_max=30, rarity_cap=0.0,  # 2026-11-18：稀有度不加战力（+8% 会让 N 胜 UR 只有 12%）
               palm_max_cm=15.0, giant_min_cm=60.0,
               giant_dr=0.015, mid_bonus=0.024, init_p=0.536,
               ab_dodge_min=0.22, ab_dodge_max=0.40, ab_true_pct=0.10, ab_scale=0.278),
}
# 旧版对比（都还带 +8% 稀有度加成）：同一组基础数值、按无词条校准的规则强度；以及词条修正前按有词条校准的强度
PRESETS["v2_nomod"] = dict(PRESETS["v2"], rarity_cap=0.08, giant_dr=0.015, mid_bonus=0.015, init_p=0.54, ab_scale=0.32)
PRESETS["v2_premodfix"] = dict(PRESETS["v2"], rarity_cap=0.08, giant_dr=0.014, mid_bonus=0.019, init_p=0.485, ab_scale=0.308)
# 稀有度仍 +8%、词条修正后的强度（2026-11-18 取消稀有度加成之前）
PRESETS["v2_rarity8"] = dict(PRESETS["v2"], rarity_cap=0.08, giant_dr=0.012, mid_bonus=0.012, init_p=0.509, ab_scale=0.314)
TIER = {"N": 0, "R": 1, "SR": 2, "SSR": 3, "UR": 4}
EDGE_TARGET = (0.62, 0.64)
TARGETS = {
    "同归于尽率": (0.18, 0.22),
    "巨物胜中型": EDGE_TARGET,
    "中型胜掌心": EDGE_TARGET,
    "掌心胜巨物(≥10倍)": EDGE_TARGET,
    "年代十分位": (0.30, 0.70),   # 最低、最高十分位胜率都要落在这个区间（旧门禁）
    "尺寸十分位": (0.30, 0.70),
}
# 三条克制规则的旋钮：(参数名, 下限, 上限, 合理区间说明)
KNOBS = {
    "巨物胜中型": ("giant_dr", -0.5, 0.8),
    "中型胜掌心": ("mid_bonus", -0.5, 1.5),
    "掌心胜巨物(≥10倍)": ("ab_scale", 0.0, 2.0),
}
SANE = {"giant_dr": (0.0, 0.40), "mid_bonus": (0.0, 0.50), "ab_scale": (0.3, 1.5), "init_p": (0.0, 0.9)}
MUTUAL_TARGET = 0.20


# ---------------------------------------------------------------- 卡池
def load_cards(path, max_year=1900):
    d = json.load(open(path, encoding="utf-8"))
    rows = [c for c in d if c.get("max_dim_cm") and c.get("year") is not None and int(c["year"]) <= max_year]
    return dict(
        cm=np.array([float(c["max_dim_cm"]) for c in rows]),
        year=np.array([int(c["year"]) for c in rows]),
        age_pct=np.array([float(c.get("age_pct", 0.5)) for c in rows]),
        tier=np.array([TIER[c["tier"]] if isinstance(c["tier"], str) else int(c["tier"]) for c in rows]),
        # 展台词条（sim_exhibits.py）用到的可见属性
        dept=np.array([c.get("department", "") for c in rows]),
        title=np.array([f"{c.get('title', '')} {c.get('short_title') or ''}" for c in rows]),
        cls_name=np.array([c.get("classification") or "" for c in rows]),
        anon=np.array([not c.get("artist") for c in rows]),
        fame=np.array([float(c.get("fame") or 0) for c in rows]),
        iconic=np.array([bool(c.get("iconic")) for c in rows]),
        fragment=np.array([bool(c.get("is_fragment")) or "fragment" in c.get("title", "").lower() for c in rows]),
        dropped=len(d) - len(rows), total=len(d),
    )


def norm_q(x, ref=None):
    """按 ref（默认就是 x 自己）的 1% / 99% 分位归一化到 0–1"""
    lo, hi = np.percentile(x if ref is None else ref, [1, 99])
    return np.clip((x - lo) / (hi - lo), 0, 1)


def compute(pool, P, ref=None):
    """ref：用另一个卡池的分位数做归一化（线上 Phase 0 子集用全量卡池的分位数，见 export_stats_v2.py）"""
    S = np.log10(pool["cm"])
    age = lambda p: np.log10(np.maximum(P["now_year"] - p["year"], 1))
    s = norm_q(S, None if ref is None else np.log10(ref["cm"]))
    a = norm_q(age(pool), None if ref is None else age(ref))  # 0=最年轻 1=最古老
    mult = 1 + P["rarity_cap"] * pool["tier"] / 4
    hp = (P["hp_min"] + (P["hp_max"] - P["hp_min"]) * s ** P["hp_gamma"]) * mult
    span = P["atk_max"] - P["atk_min"]
    if P["atk_mode"] == "abs":
        atk = P["atk_min"] + span * (P["w_abs"] * a + (1 - P["w_abs"]) * pool["age_pct"])
    else:  # tenure：馆内资历为主 + 绝对年份 ±abs_pts
        atk = P["atk_min"] + span * pool["age_pct"] + P["abs_pts"] * (2 * a - 1)
    atk = atk * mult
    crit = (P["crit_min"] + (P["crit_max"] - P["crit_min"]) * (1 - s)) / 100
    cls = np.where(pool["cm"] < P["palm_max_cm"], 0, np.where(pool["cm"] >= P["giant_min_cm"], 2, 1))  # 0掌心 1中型 2巨物
    return dict(S=S, s=s, a=a, hp=np.round(hp), atk=np.round(atk), crit=crit, cls=cls, tier=pool["tier"], year=pool["year"])


# ---------------------------------------------------------------- 对战
def fight(st, A, B, P, rng, modA=None, modB=None):
    """modA / modB：展台词条给 A / B 的加成，键 atk/hp（倍率）、atk_add（攻击加点）、crit/dodge（加到概率上）、first（每回合抢到先手的概率 0–1，True 视为 1；抢到即按抢先一步结算）。
    值可以是标量或长度 n 的数组。"""
    n = len(A)
    mA, mB = modA or {}, modB or {}
    hpA = np.round(st["hp"][A] * mA.get("hp", 1.0)).astype(float)
    hpB = np.round(st["hp"][B] * mB.get("hp", 1.0)).astype(float)
    atkA = np.round(st["atk"][A] * mA.get("atk", 1.0)) + mA.get("atk_add", 0)
    atkB = np.round(st["atk"][B] * mB.get("atk", 1.0)) + mB.get("atk_add", 0)
    critA, critB = st["crit"][A] + mA.get("crit", 0.0), st["crit"][B] + mB.get("crit", 0.0)
    dodA, dodB = np.broadcast_to(mA.get("dodge", 0.0), (n,)), np.broadcast_to(mB.get("dodge", 0.0), (n,))
    firstA = np.broadcast_to(np.asarray(mA.get("first", 0.0), float), (n,))
    firstB = np.broadcast_to(np.asarray(mB.get("first", 0.0), float), (n,))
    maxA, maxB = hpA.copy(), hpB.copy()
    cA, cB = st["cls"][A], st["cls"][B]
    ratio = st["S"][A] - st["S"][B]  # log10(A/B)
    ab_A = (cA == 0) & (cB == 2) & (-ratio >= np.log10(P["ab_ratio"]))  # A 是掌心件，触发钻缝
    ab_B = (cB == 0) & (cA == 2) & (ratio >= np.log10(P["ab_ratio"]))
    dodge = P["ab_scale"] * (P["ab_dodge_min"] + (P["ab_dodge_max"] - P["ab_dodge_min"]) * np.clip(np.abs(ratio) - 1.0, 0, 1))
    true_pct = P["ab_scale"] * P["ab_true_pct"]
    # 出手伤害倍率（只作用于普通伤害，不作用于钻缝真伤）
    multA = np.where((cA == 1) & (cB == 0), 1 + P["mid_bonus"], 1.0) * np.where((cA == 1) & (cB == 2), 1 - P["giant_dr"], 1.0)
    multB = np.where((cB == 1) & (cA == 0), 1 + P["mid_bonus"], 1.0) * np.where((cB == 1) & (cA == 2), 1 - P["giant_dr"], 1.0)
    end_round = np.full(n, P["rounds"])
    smallA = (st["S"][A] < st["S"][B]) | ((st["S"][A] == st["S"][B]) & (rng.random(n) < 0.5))  # A 尺寸更小 → 抢先
    any_first = bool(firstA.any() or firstB.any())

    def hit(atk, crit_base, att_ab, dfn_ab, dfn_max, mult, dfn_dodge):
        crit_p = crit_base + np.where(att_ab, P["ab_crit_bonus"], 0)
        crit = rng.random(n) < crit_p
        dmg = atk * np.where(crit, 1.5, 1.0) * mult
        dmg = dmg + np.where(att_ab & crit, true_pct * dfn_max, 0)
        dodged = dfn_ab & (rng.random(n) < dodge)
        if dfn_dodge.any():
            dodged = dodged | (rng.random(n) < dfn_dodge)
        return np.where(dodged, 0.0, dmg)

    for r in range(P["rounds"]):
        alive = (hpA > 0) & (hpB > 0)
        if not alive.any():
            break
        dA = hit(atkA, critA, ab_A, ab_B, maxB, multA, dodB) * alive
        dB = hit(atkB, critB, ab_B, ab_A, maxA, multB, dodA) * alive
        if P["init_p"] > 0 or any_first:  # 抢先一步：小的一方先出手，先手打倒对方则对方不能还手
            init = rng.random(n) < P["init_p"]
            orderA = smallA
            if any_first:  # 词条先手：本回合按概率抢到先手；只有一方抢到时以它为准
                fA, fB = rng.random(n) < firstA, rng.random(n) < firstB
                orderA = np.where(fA ^ fB, fA, smallA)
                init = init | fA | fB
            killB, killA = (hpB - dA) <= 0, (hpA - dB) <= 0
            dB = np.where(init & orderA & killB, 0.0, dB)
            dA = np.where(init & ~orderA & killA, 0.0, dA)
        hpB -= dA
        hpA -= dB
        newly = alive & ((hpA <= 0) | (hpB <= 0))
        end_round[newly] = r + 1
    ab_any = ab_A | ab_B
    deadA, deadB = hpA <= 0, hpB <= 0
    mutual = deadA & deadB
    coin = rng.random(n) < 0.5
    ra, rb = hpA / maxA, hpB / maxB
    win = np.where(deadB & ~deadA, True, np.where(deadA & ~deadB, False,
                   np.where(mutual, np.where(hpA != hpB, hpA > hpB, coin),
                            np.where(ra != rb, ra > rb, coin))))
    timeout = ~deadA & ~deadB
    return win, mutual, timeout, end_round, ab_any


def deciles(x, sel):
    edges = np.quantile(x, np.linspace(0, 1, 11))
    return np.clip(np.searchsorted(edges, sel, side="right") - 1, 0, 9)


EDGES = {  # 指标名 -> (攻方体型, 守方体型, 是否只看 ≥10 倍)
    "巨物胜中型": (2, 1, False),
    "中型胜掌心": (1, 0, False),
    "掌心胜巨物(≥10倍)": (0, 2, True),
}


def edge_pairs(st, P, name, k, seed):
    ca, cb, ten_only = EDGES[name]
    ia, ib = np.where(st["cls"] == ca)[0], np.where(st["cls"] == cb)[0]
    if len(ia) == 0 or len(ib) == 0:
        return None, None
    rng = np.random.default_rng(seed)
    a, b = rng.choice(ia, k), rng.choice(ib, k)
    if ten_only:
        keep = (st["S"][b] - st["S"][a]) >= np.log10(P["ab_ratio"])
        a, b = a[keep], b[keep]
        if len(a) == 0:
            return None, None
    return a, b


def edge_rate(st, P, name, k=60000, seed=7):
    a, b = edge_pairs(st, P, name, k, seed)
    if a is None:
        return float("nan")
    return float(fight(st, a, b, P, np.random.default_rng(seed + 1))[0].mean())


def mutual_rate(st, P, k=40000, seed=9):
    rng = np.random.default_rng(seed)
    n = len(st["hp"])
    A, B = rng.integers(0, n, k), rng.integers(0, n, k)
    return float(fight(st, A, B, P, np.random.default_rng(seed + 1))[1].mean())


def calibrate(st, P, k=40000, iters=14, target=0.63, passes=2):
    """先二分 init_p 让同归率 = 20%，再对三条边分别二分规则旋钮让胜率 = target；交替 passes 轮。
    同一组随机数（common random numbers），保证单调。"""
    P = dict(P)
    for _ in range(passes):
        lo, hi = 0.0, 1.0
        if mutual_rate(st, dict(P, init_p=0.0), k) <= MUTUAL_TARGET:
            P["init_p"] = 0.0
        else:
            for _ in range(iters):
                mid = (lo + hi) / 2
                if mutual_rate(st, dict(P, init_p=mid), k) > MUTUAL_TARGET:
                    lo = mid
                else:
                    hi = mid
            P["init_p"] = round((lo + hi) / 2, 3)
        P = _calibrate_edges(st, P, k, iters, target)
    return P


def _calibrate_edges(st, P, k, iters, target):
    P = dict(P)
    for name, (key, lo, hi) in KNOBS.items():
        f = lambda v: edge_rate(st, dict(P, **{key: v}), name, k)
        flo, fhi = f(lo), f(hi)
        if np.isnan(flo):
            continue
        # 三个旋钮都让「这条边的攻方」胜率随旋钮单调上升
        if flo >= target:
            P[key] = lo
            continue
        if fhi <= target:
            P[key] = hi
            continue
        for _ in range(iters):
            mid = (lo + hi) / 2
            if f(mid) < target:
                lo = mid
            else:
                hi = mid
        P[key] = round((lo + hi) / 2, 3)
    return P


def metrics(pool, P, M=300000, seed=11, full=True):
    rng = np.random.default_rng(seed)
    st = compute(pool, P)
    n = len(st["hp"])
    A, B = rng.integers(0, n, M), rng.integers(0, n, M)
    win, mutual, timeout, endr, ab = fight(st, A, B, P, rng)
    out = dict(
        卡数=n, 掌心占比=float((st["cls"] == 0).mean()), 中型占比=float((st["cls"] == 1).mean()), 巨物占比=float((st["cls"] == 2).mean()),
        同归于尽率=float(mutual.mean()), 超时率=float(timeout.mean()), 结束回合中位数=float(np.median(endr)),
        钻缝触发率=float(ab.mean()),
        HP范围=(float(st["hp"].min()), float(st["hp"].max())), ATK范围=(float(st["atk"].min()), float(st["atk"].max())),
    )
    k = 120000 if full else 40000
    for name in EDGES:
        out[name] = edge_rate(st, P, name, k, seed + 3)
    a, b = edge_pairs(st, P, "掌心胜巨物(≥10倍)", k, seed + 3)
    out["掌心对巨物中≥10倍的比例"] = (0 if a is None else len(a)) / k
    out["尺寸十分位胜率"] = [float(win[deciles(st["s"], st["s"][A]) == i].mean()) for i in range(10)]
    out["绝对年代十分位胜率"] = [float(win[deciles(st["a"], st["a"][A]) == i].mean()) for i in range(10)]
    out["年代十分位"] = out["绝对年代十分位胜率"]
    out["尺寸十分位"] = out["尺寸十分位胜率"]
    ia, ib = np.where(st["tier"] == 0)[0], np.where(st["tier"] == 4)[0]
    if len(ia) and len(ib):
        a, b = rng.choice(ia, k), rng.choice(ib, k)
        out["N胜UR"] = float(fight(st, a, b, P, rng)[0].mean())
    if not full:
        return out
    big = (st["S"][A] - st["S"][B]) >= 1
    small = (st["S"][B] - st["S"][A]) >= 1
    out["相差10倍时大者胜率"] = float(np.concatenate([win[big], ~win[small]]).mean())
    late, bce = np.where(st["year"] >= 1850)[0], np.where(st["year"] < 0)[0]
    if len(late) and len(bce):
        a, b = rng.choice(late, 60000), rng.choice(bce, 60000)
        out["1850后胜公元前"] = float(fight(st, a, b, P, rng)[0].mean())
    # 同档体型内部对局（无专门规则）的同归率，供参考
    same = st["cls"][A] == st["cls"][B]
    out["同档内同归率"] = float(mutual[same].mean())
    return out


def in_range(m, k):
    lo, hi = TARGETS[k]
    v = m[k]
    if isinstance(v, list):
        return lo <= min(v) and max(v) <= hi
    return lo <= v <= hi


def dist(m, k):
    lo, hi = TARGETS[k]
    v = m[k]
    vals = v if isinstance(v, list) else [v]
    return sum(max(0, lo - x) + max(0, x - hi) for x in vals) if isinstance(v, list) else \
        (0 if lo <= v <= hi else min(abs(v - lo), abs(v - hi)))


def knob_penalty(P):
    s = 0.0
    for key, (lo, hi) in SANE.items():
        v = P[key]
        s += max(0, lo - v) + max(0, v - hi)
    return s


def score(m, P):
    return sum(dist(m, k) for k in TARGETS) + knob_penalty(P)


def show(m, P, title):
    print(f"\n=== {title} ===")
    print(f"卡数 {m['卡数']}；体型占比 掌心 {m['掌心占比']:.0%} / 中型 {m['中型占比']:.0%} / 巨物 {m['巨物占比']:.0%}；"
          f"钻缝触发占全部对局 {m['钻缝触发率']:.1%}")
    print(f"实际面板 HP {m['HP范围'][0]:.0f}–{m['HP范围'][1]:.0f}  ATK {m['ATK范围'][0]:.0f}–{m['ATK范围'][1]:.0f}")
    print(f"规则强度：厚重压制 giant_dr={P['giant_dr']:.1%}  稳准拍碎 mid_bonus={P['mid_bonus']:.1%}  "
          f"钻缝修脚 ×{P['ab_scale']:.2f} → 闪避 {P['ab_scale']*P['ab_dodge_min']:.0%}–{P['ab_scale']*P['ab_dodge_max']:.0%} / "
          f"真伤 {P['ab_scale']*P['ab_true_pct']:.1%} / 暴击 +{P['ab_crit_bonus']:.0%}  抢先一步 init_p={P['init_p']:.0%}")
    print(f"同归于尽率 {m['同归于尽率']:.1%}（目标 18–22%）  超时 {m['超时率']:.1%}  结束回合中位数 {m['结束回合中位数']:.0f}"
          + (f"  同档内同归率 {m['同档内同归率']:.1%}" if "同档内同归率" in m else ""))
    print(f"巨物胜中型 {m['巨物胜中型']:.1%}  中型胜掌心 {m['中型胜掌心']:.1%}  "
          f"掌心胜巨物(≥10倍) {m['掌心胜巨物(≥10倍)']:.1%}（掌心对巨物里 ≥10 倍的占 {m['掌心对巨物中≥10倍的比例']:.0%}）")
    if "N胜UR" in m or "1850后胜公元前" in m:
        print(f"N 胜 UR {m.get('N胜UR', float('nan')):.1%}   相差 10 倍时大者胜率 {m.get('相差10倍时大者胜率', float('nan')):.1%}   "
              f"1850 年后的卡胜公元前的卡 {m.get('1850后胜公元前', float('nan')):.1%}")
    print("尺寸十分位胜率    ", " ".join(f"{x:.0%}" for x in m["尺寸十分位胜率"]))
    print("绝对年代十分位胜率", " ".join(f"{x:.0%}" for x in m["绝对年代十分位胜率"]))
    print("目标达成：", {k: ("✓" if in_range(m, k) else "✗") for k in TARGETS})


# v2 搜索空间：只搜基础数值，三条规则的强度由 calibrate() 自动求出
SPACE = dict(
    hp=[(88, 238), (100, 200), (110, 180)],
    hp_gamma=[0.7, 1.0],
    atk=[(22, 30), (24, 30), (25, 29), (26, 28)],
    abs_pts=[0.0, 1.0, 2.0],
    palm_max_cm=[15.0, 25.0],
    giant_min_cm=[60.0, 80.0, 100.0],
    crit=[(6, 42), (6, 30)],
)


def expand(base, combo):
    P = dict(base)
    for key, v in combo.items():
        if key in ("hp", "atk", "crit"):
            P[f"{key}_min"], P[f"{key}_max"] = v
        else:
            P[key] = v
    return P


def search(pool, base, space, top=10):
    keys = list(space)
    combos = list(itertools.product(*[space[k] for k in keys]))
    print(f"\n搜索 {len(combos)} 组基础数值（每组自动校准三条克制规则到 63%）……", flush=True)
    rows = []
    for i, combo in enumerate(combos):
        kv = dict(zip(keys, combo))
        P = expand(base, kv)
        st = compute(pool, P)
        P = calibrate(st, P, k=15000, iters=9)
        m = metrics(pool, P, M=40000, seed=5, full=False)
        rows.append((score(m, P), kv, P, m))
        if (i + 1) % 100 == 0:
            print(f"  已完成 {i + 1}/{len(combos)}", flush=True)
    rows.sort(key=lambda r: r[0])
    print(f"\n离目标最近的前 {top} 组（偏差=各项离目标区间的距离之和 + 规则强度超出合理区间的部分）：")
    for sc, kv, P, m in rows[:top]:
        print(f"偏差 {sc:.3f} | {kv}\n"
              f"    压制 {P['giant_dr']:.0%} 拍碎 {P['mid_bonus']:.0%} 钻缝×{P['ab_scale']:.2f} 抢先 {P['init_p']:.0%} | "
              f"同归 {m['同归于尽率']:.1%} 巨>中 {m['巨物胜中型']:.0%} 中>掌 {m['中型胜掌心']:.0%} 掌>巨 {m['掌心胜巨物(≥10倍)']:.0%} "
              f"年代 {min(m['年代十分位']):.0%}–{max(m['年代十分位']):.0%} 尺寸 {min(m['尺寸十分位']):.0%}–{max(m['尺寸十分位']):.0%} N胜UR {m.get('N胜UR', float('nan')):.0%}")
    n_all = sum(1 for r in rows if all(in_range(r[3], k) for k in TARGETS) and knob_penalty(r[2]) == 0)
    print(f"\n全部目标达标且规则强度在合理区间的组数：{n_all}/{len(rows)}")
    best = rows[0][2]
    st = compute(pool, best)
    best = calibrate(st, best, k=80000, iters=16)  # 用更多样本复核校准
    show(metrics(pool, best), best, "最优组（大样本复核）")
    return rows


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--cards", required=True)
    ap.add_argument("--preset", choices=list(PRESETS), default="v2")
    ap.add_argument("--search", action="store_true")
    ap.add_argument("--max-year", type=int, default=1900)
    args = ap.parse_args()
    pool = load_cards(args.cards, args.max_year)
    print(f"读入 {pool['total']} 张，去掉无尺寸/无年份/晚于 {args.max_year} 年的 {pool['dropped']} 张")
    P = PRESETS[args.preset]
    show(metrics(pool, P), P, f"{args.preset} 默认数值")
    if args.search:
        search(pool, PRESETS["v2"], SPACE)
