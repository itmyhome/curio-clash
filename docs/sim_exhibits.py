#!/usr/bin/env python3
"""
sim_exhibits.py —— 《CURIO CLASH》展台词条（Exhibit Modifiers）数值表 + 模拟验证（依赖 sim_curio.py 和 numpy）

词条表就是下面的 MODS（文档 docs/exhibit_modifiers_v1.md 由它的输出整理），改数值只改这里。

总案规则：第 3 局起，Bout 1/2/3 各随机挂 1 个词条（3 个互不相同），80% 尺寸/年代/草根名作反差类 + 20% 部门彩蛋类；
UI 自动高亮手牌里命中的卡。触发条件只用玩家看得见的信息：尺寸 cm、年份、部门、作者署名、残片，
以及自己手牌的稀有度（自己的卡自己知道）。

词条三种作用方式：
  self  卡牌自身满足条件就生效；双方都命中则双方都生效
  pair  比较双方后，符合条件的一方生效（如“尺寸小 3 倍以上的一方”）
效果五种：atk_pt（攻击加点，ATK 只有 26–28，百分比加成取整后本来就是 +1/+2）、hp（生命倍率）、crit / dodge（概率加点，dodge 是对所有来袭攻击的闪避，和钻缝闪避独立判定）、
          first（每回合抢到先手的概率，抢到即按“抢先一步”结算：先手打倒对方则对方不能还手）。

强度怎么定：每个词条单独二分，使“命中方 vs 未命中方”的胜率比无词条时 +HIT_DELTA（减益词条 −HIT_DELTA）。
          即：把对的卡放到对的展台上，单场胜率固定多 HIT_DELTA 个百分点（命中的卡本身强弱不同，所以不用绝对胜率当目标）。

用法：
  python3 sim_exhibits.py --cards cards_master_clean.json               # 用 MODS 里的当前强度体检
  python3 sim_exhibits.py --cards cards_master_clean.json --calibrate   # ①定词条强度 ②带词条重校四条基础规则 ③再微调词条，然后体检
  python3 sim_exhibits.py --cards ... --calibrate --delta 0.15          # 命中词条的胜率加成改成 +15 个百分点
"""
import argparse
import itertools
import re

import numpy as np

import sim_curio as sc

HIT_DELTA = 0.15  # 2026-11-18 已定：+15 个百分点（+10 / +20 的对比见 docs/exhibit_modifiers_v1.md）
CONTRAST_SHARE = 0.80  # 反差类合计 80%，部门彩蛋 20%

WEAPON_RE = re.compile(
    r"\b(swords?|daggers?|dirks?|helmets?|helm|spears?|spearheads?|lances?|axes?|ax|arrowheads?|arrows?|shields?|"
    r"armou?r|cuirass|gauntlets?|knives|knife|maces?|blades?|halberds?|pistols?|guns?|rifles?|muskets?|crossbows?|"
    r"quivers?|tsuba|katana|wakizashi|scabbards?|sabers?|sabres?|rapiers?|scimitars?|poleaxe|glaive|"
    r"warriors?|soldiers?|knights?|battles?|samurai|archers?|horsem[ae]n|cavalry|guards?|hunters?|hunt|hunting)\b", re.I)
COSTUME_RE = re.compile(
    r"\b(dress|gown|robe|coat|jacket|cloak|shawl|hat|bonnet|cap|shoes?|slippers?|boots?|gloves?|fan|purse|bag|vest|"
    r"waistcoat|kimono|sash|belt|stockings?|corset|bodice|skirt|apron|veil|handkerchief|collar|cuffs?|textile|tapestry|"
    r"embroider\w*|lace|velvet|silk|brocade|sampler|costume|garment|tunic|turban)\b", re.I)
_HAS_CACHE = {}


def _has(titles, rx):
    key = (id(titles), rx.pattern)
    if key not in _HAS_CACHE:
        _HAS_CACHE[key] = np.array([bool(rx.search(t)) for t in titles])
    return _HAS_CACHE[key]


# 每行：id, 类别, 中文名, 英文名, 触发说明, 作用方式, 条件, 效果, 方向(+1 增益 / -1 减益), 当前强度
# 条件：self → f(pool) 返回每张卡是否命中；pair → f(st, A, B) 返回 A 是否是受益方
MODS = [
    # ---- 尺寸反差
    dict(id="S1", cat="尺寸", name="掌心暗器展", en="Pocket Arsenal", trig="尺寸 < 5 cm", kind="self",
         cond=lambda p: p["cm"] < 5, eff="atk_pt", sign=1, val=2),
    dict(id="S2", cat="尺寸", name="巨物搬运日", en="Heavy Lifting Day", trig="尺寸 ≥ 100 cm", kind="self",
         cond=lambda p: p["cm"] >= 100, eff="hp", sign=1, val=0.07),
    dict(id="S3", cat="尺寸", name="比例尺之夜", en="Scale Night", trig="双方中尺寸较大的一方", kind="pair",
         cond=lambda st, A, B: st["S"][A] > st["S"][B], eff="first", sign=1, val=0.45),
    dict(id="S4", cat="尺寸", name="以小博大", en="David's Bounty", trig="尺寸比对手小 3 倍以上", kind="pair",
         cond=lambda st, A, B: (st["S"][B] - st["S"][A]) >= np.log10(3), eff="crit", sign=1, val=0.12),
    dict(id="S5", cat="尺寸", name="刚刚好展柜", en="Goldilocks Shelf", trig="尺寸 20–40 cm", kind="self",
         cond=lambda p: (p["cm"] >= 20) & (p["cm"] < 40), eff="dodge", sign=1, val=0.08),
    # ---- 年代反差
    dict(id="A1", cat="年代", name="公元前老祖", en="BCE Elders", trig="公元前", kind="self",
         cond=lambda p: p["year"] < 0, eff="hp", sign=1, val=0.07),
    dict(id="A2", cat="年代", name="维多利亚末班车", en="Last Train to 1900", trig="1850–1900 年", kind="self",
         cond=lambda p: p["year"] >= 1850, eff="atk_pt", sign=1, val=2),
    dict(id="A3", cat="年代", name="千年代沟", en="Millennium Gap", trig="比对手年轻 1000 年以上", kind="pair",
         cond=lambda st, A, B: (st["year"][A] - st["year"][B]) >= 1000, eff="atk_pt", sign=1, val=2),
    dict(id="A4", cat="年代", name="约莫年份", en="Circa Something", trig="年份是整百（馆方只敢写“约”）", kind="self",
         cond=lambda p: p["year"] % 100 == 0, eff="crit", sign=1, val=0.15),
    # ---- 草根 / 名作反差
    dict(id="G1", cat="草根名作", name="草根逆袭", en="Underdog Hour", trig="稀有度比对手低的一方", kind="pair",
         cond=lambda st, A, B: st["tier"][A] < st["tier"][B], eff="atk_pt", sign=1, val=2),
    dict(id="G2", cat="草根名作", name="名作恐高", en="Stage Fright", trig="SSR / UR / 镇馆名作（减益）", kind="self",
         cond=lambda p: (p["tier"] >= 3) | p["iconic"], eff="atk_pt", sign=-1, val=1),
    dict(id="G3", cat="草根名作", name="残片的尊严", en="Fragment Pride", trig="残片", kind="self",
         cond=lambda p: p["fragment"], eff="hp", sign=1, val=0.07),
    dict(id="G4", cat="草根名作", name="无名工匠", en="Unknown Maker", trig="无作者署名且无名气", kind="self",
         cond=lambda p: p["anon"] & (p["fame"] == 0), eff="dodge", sign=1, val=0.09),
    # ---- 部门彩蛋
    dict(id="D1", cat="部门彩蛋", name="武器库开放日", en="Armory Open Day",
         trig="Arms and Armor，或名称里有兵器 / 武人（刀剑、盔甲、弓箭、骑士、狩猎……）", kind="self",
         cond=lambda p: (p["dept"] == "Arms and Armor") | _has(p["title"], WEAPON_RE), eff="atk_pt", sign=1, val=2),
    dict(id="D2", cat="部门彩蛋", name="乐器馆夜演", en="Night Concert", trig="Musical Instruments", kind="self",
         cond=lambda p: p["dept"] == "Musical Instruments", eff="crit", sign=1, val=0.13),
    dict(id="D3", cat="部门彩蛋", name="古着走秀", en="Costume Runway",
         trig="Costume Institute，或织物类 / 名称里有衣帽鞋包", kind="self",
         cond=lambda p: (p["dept"] == "Costume Institute") | np.char.startswith(p["cls_name"], "Textiles")
         | _has(p["title"], COSTUME_RE), eff="dodge", sign=1, val=0.08),
    dict(id="D4", cat="部门彩蛋", name="暗房显影", en="Darkroom", trig="Photographs", kind="self",
         cond=lambda p: p["dept"] == "Photographs", eff="first", sign=1, val=0.65),
    dict(id="D5", cat="部门彩蛋", name="丝路驿站", en="Silk Road Inn", trig="Asian Art / Islamic Art", kind="self",
         cond=lambda p: np.isin(p["dept"], ["Asian Art", "Islamic Art"]), eff="hp", sign=1, val=0.06),
]
VMAX = {"hp": 0.8, "crit": 0.6, "dodge": 0.6, "first": 1.0}
EFF_CN = {"atk_pt": "攻击", "hp": "生命", "crit": "暴击率", "dodge": "闪避", "first": "先手概率"}


def weights(mods_list=None):
    ML = MODS if mods_list is None else mods_list
    n_c = sum(m["cat"] != "部门彩蛋" for m in ML)
    n_d = len(ML) - n_c
    return np.array([CONTRAST_SHARE / n_c if m["cat"] != "部门彩蛋" else (1 - CONTRAST_SHARE) / n_d for m in ML])


def fmt_effect(m, val=None):
    val = m["val"] if val is None else val
    if m["eff"] == "first":
        return f"每回合 {val:.0%} 概率抢先手"
    s = "+" if m["sign"] > 0 else "−"
    if m["eff"] == "atk_pt":
        return f"攻击 {s}{val:.0f}"
    return f"{EFF_CN[m['eff']]} {s}{val:.0%}"


# ---------------------------------------------------------------- 词条 → 双方加成
def hits(m, pool, st, A, B):
    """返回 (A 是否受益, B 是否受益)"""
    if m["kind"] == "self":
        c = m["cond"](pool)
        return c[A], c[B]
    return m["cond"](st, A, B), m["cond"](st, B, A)


def to_mod(m, hit, val):
    v = m["sign"] * (m["val"] if val is None else val)
    if m["eff"] == "first":
        return {"first": np.where(hit, v, 0.0)}
    v = m["sign"] * (m["val"] if val is None else val)
    if m["eff"] == "atk_pt":
        return {"atk_add": np.where(hit, v, 0)}
    if m["eff"] == "hp":
        return {m["eff"]: np.where(hit, 1 + v, 1.0)}
    return {m["eff"]: np.where(hit, v, 0.0)}


def fight_mod(st, pool, P, A, B, m, rng, val=None):
    hA, hB = hits(m, pool, st, A, B)
    return sc.fight(st, A, B, P, rng, to_mod(m, hA, val), to_mod(m, hB, val)), hA, hB


# ---------------------------------------------------------------- 单个词条：命中方 vs 未命中方
def hit_pairs(m, pool, st, k, seed):
    rng = np.random.default_rng(seed)
    n = len(st["hp"])
    if m["kind"] == "self":
        c = m["cond"](pool)
        ia, ib = np.where(c)[0], np.where(~c)[0]
        if len(ia) == 0 or len(ib) == 0:
            return None, None
        return rng.choice(ia, k), rng.choice(ib, k)
    A, B = rng.integers(0, n, k * 4), rng.integers(0, n, k * 4)
    keep = m["cond"](st, A, B) & ~m["cond"](st, B, A)
    return A[keep][:k], B[keep][:k]


def hit_rate(m, pool, st, P, val=None, k=40000, seed=3):
    A, B = hit_pairs(m, pool, st, k, seed)
    if A is None:
        return float("nan"), float("nan")
    base = float(sc.fight(st, A, B, P, np.random.default_rng(seed + 1))[0].mean())
    with_mod = float(fight_mod(st, pool, P, A, B, m, np.random.default_rng(seed + 1), val)[0][0].mean())
    return base, with_mod


def calibrate_mod(m, pool, st, P, k=40000, iters=14):
    base = hit_rate(m, pool, st, P, 0.0, k)[0]
    target = base + m["sign"] * HIT_DELTA
    if m["eff"] == "atk_pt":  # 整数加点：取离目标最近的
        return min(range(1, 6), key=lambda v: abs(hit_rate(m, pool, st, P, v, k)[1] - target))
    lo, hi = 0.0, VMAX[m["eff"]]
    f = lambda v: hit_rate(m, pool, st, P, v, k)[1]
    for _ in range(iters):
        mid = (lo + hi) / 2
        better = f(mid) < target if m["sign"] > 0 else f(mid) > target
        if better:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def nice(m, v):
    """取整成玩家看得懂的数：攻击是整数点，生命取整到 1%，暴击/闪避取整到 1 个百分点"""
    if v is None:
        return None
    if m["eff"] == "first":  # 先手概率取整到 5%
        return round(round(v * 20) / 20, 2)
    return int(v) if m["eff"] == "atk_pt" else round(v, 2)


# ---------------------------------------------------------------- 全局：每场都挂随机词条时，克制环/同归/年代还成立吗
def global_metrics(pool, st, P, M=240000, seed=11):
    rng = np.random.default_rng(seed)
    n = len(st["hp"])
    w = weights()
    A, B = rng.integers(0, n, M), rng.integers(0, n, M)
    mid = rng.choice(len(MODS), M, p=w)
    win = np.zeros(M, bool)
    mutual = np.zeros(M, bool)
    for j, m in enumerate(MODS):
        sel = np.where(mid == j)[0]
        (wj, mj, *_), _, _ = fight_mod(st, pool, P, A[sel], B[sel], m, rng)
        win[sel], mutual[sel] = wj, mj
    out = dict(同归于尽率=float(mutual.mean()))
    cls = st["cls"]
    for name, (ca, cb, ten) in sc.EDGES.items():
        sel = (cls[A] == ca) & (cls[B] == cb)
        if ten:
            sel &= (st["S"][B] - st["S"][A]) >= np.log10(P["ab_ratio"])
        out[name] = float(win[sel].mean())
    out["尺寸十分位"] = [float(win[sc.deciles(st["s"], st["s"][A]) == i].mean()) for i in range(10)]
    out["年代十分位"] = [float(win[sc.deciles(st["a"], st["a"][A]) == i].mean()) for i in range(10)]
    late = (st["year"][A] >= 1850) & (st["year"][B] < 0)
    out["1850后胜公元前"] = float(win[late].mean())
    nu = (st["tier"][A] == 0) & (st["tier"][B] == 4)
    out["N胜UR"] = float(win[nu].mean())
    return out


# ---------------------------------------------------------------- 带词条时重新校准四条基础规则
def _mod_assign(n, seed):
    return np.random.default_rng(seed).choice(len(MODS), n, p=weights())


def _run_mods(st, pool, P, A, B, mid, seed):
    rng = np.random.default_rng(seed)
    win, mutual = np.zeros(len(A), bool), np.zeros(len(A), bool)
    for j, m in enumerate(MODS):
        sel = np.where(mid == j)[0]
        if len(sel):
            (wj, mj, *_), _, _ = fight_mod(st, pool, P, A[sel], B[sel], m, rng)
            win[sel], mutual[sel] = wj, mj
    return win, mutual


def calibrate_base_with_mods(pool, st, P, k=40000, iters=12, passes=2):
    """和 sim_curio.calibrate 相同，但每场都挂随机词条（第 3 局起的实际体验）"""
    P = dict(P)
    n = len(st["hp"])
    rng = np.random.default_rng(91)
    A0, B0 = rng.integers(0, n, k), rng.integers(0, n, k)
    mid0 = _mod_assign(k, 92)
    edge = {}
    for name in sc.EDGES:
        a, b = sc.edge_pairs(st, P, name, k, 93)
        edge[name] = (a, b, _mod_assign(len(a), 94))

    def bisect(f, lo, hi, target):
        if f(lo) >= target:
            return lo
        if f(hi) <= target:
            return hi
        for _ in range(iters):
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if f(mid) < target else (lo, mid)
        return round((lo + hi) / 2, 3)

    for _ in range(passes):
        # 同归率随 init_p 下降，所以对“1 − 同归率”二分（它随 init_p 上升）
        P["init_p"] = bisect(lambda v: 1 - _run_mods(st, pool, dict(P, init_p=v), A0, B0, mid0, 95)[1].mean(),
                             0.0, 1.0, 1 - sc.MUTUAL_TARGET)
        for name, (key, lo, hi) in sc.KNOBS.items():
            a, b, mid = edge[name]
            P[key] = bisect(lambda v: _run_mods(st, pool, dict(P, **{key: v}), a, b, mid, 96)[0].mean(), lo, hi, 0.63)
    return P


# ---------------------------------------------------------------- 整局：Ban 1 Pick 3，会看词条布阵 vs 随手布阵
def _place_score(pool, st, card, m):
    """布阵方给一张卡、一个词条估一个“值不值得放”的分（只看自己能看到的信息）"""
    if m["kind"] == "self":
        return m["sign"] * m["cond"](pool)[card].astype(float)
    if m["id"] == "S4":  # 小的更可能受益
        return (1 - st["s"][card]) - 0.5
    if m["id"] == "S3":  # 大的更可能受益
        return st["s"][card] - 0.5
    if m["id"] == "A3":  # 年轻的更可能受益
        return (1 - st["a"][card]) - 0.5
    if m["id"] == "G1":  # 稀有度低的更可能受益（自己的稀有度自己知道）
        return (1 - st["tier"][card] / 4) - 0.5
    return np.zeros(len(card))


def match_sim(pool, st, P, N=60000, seed=21, hand=5, reveal=True, mods_list=None):
    """默认值是 2026-11-18 定的正式规则：抽 5 ban 1、4 选 3，词条在 ban 之前公布（旧规则是 hand=4, reveal=False）。
    每局：3 个不同词条分配给 Bout 1/2/3；双方各抽 hand 张；各自 ban 掉对手 1 张；从剩下的牌里选 3 张排到 3 个 Bout。
    A 方按词条布阵（最大化“命中增益 − 命中减益”，比较型词条按尺寸/年代/稀有度粗估），B 方随手 ban、随手选、随手排。
    reveal=False：词条在 ban 之后才公布，A 只能随手 ban；reveal=True：ban 之前公布，A ban 掉 B 手里最能吃到词条的那张。
    hand=5 时剩 4 张选 3 张：A 只按词条选（不看面板强弱），这样测到的是“词条布阵”本身的价值。"""
    ML = MODS if mods_list is None else mods_list
    rng = np.random.default_rng(seed)
    n = len(st["hp"])
    w = weights(ML)
    mods = np.array([rng.choice(len(ML), 3, replace=False, p=w) for _ in range(N)])
    handA = rng.integers(0, n, (N, hand))
    handB = rng.integers(0, n, (N, hand))
    rows = np.arange(N)

    def score_mat(cards):  # cards (N, h) → (N, h, 3)：每张卡放到每个 Bout 的得分
        out = np.zeros(cards.shape + (3,))
        for bout in range(3):
            for j, m in enumerate(ML):
                sel = mods[:, bout] == j
                if sel.any():
                    for c in range(cards.shape[1]):
                        out[sel, c, bout] = _place_score(pool, st, cards[sel, c], m)
        return out

    def drop(cards, idx):
        mask = np.ones(cards.shape, bool)
        mask[rows, idx] = False
        return cards[mask].reshape(N, cards.shape[1] - 1)

    keepA = drop(handA, rng.integers(0, hand, N))  # B 随手 ban A 一张
    if reveal:  # A 看到词条后 ban 掉 B 最能吃到词条的那张（B 会随手排，所以按 3 个 Bout 的平均得分）
        keepB = drop(handB, score_mat(handB).clip(min=0).mean(2).argmax(1))
    else:
        keepB = drop(handB, rng.integers(0, hand, N))

    k = keepA.shape[1]
    perms = list(itertools.permutations(range(k), 3))
    sm = score_mat(keepA)
    tot = np.stack([sm[:, p[0], 0] + sm[:, p[1], 1] + sm[:, p[2], 2] for p in perms], 1)
    tot += rng.random(tot.shape) * 1e-6  # 同分时随机
    bp = np.array(perms)[tot.argmax(1)]
    smart = keepA[rows[:, None], bp]
    pick = lambda keep: keep[rows[:, None], np.array([rng.permutation(keep.shape[1])[:3] for _ in range(N)])]
    randA, randB = pick(keepA), pick(keepB)

    def play(cardsA, cardsB):
        bout_win = np.zeros((N, 3), bool)
        hitA = np.zeros((N, 3), bool)
        hitB = np.zeros((N, 3), bool)
        for bout in range(3):
            for j, m in enumerate(ML):
                sel = np.where(mods[:, bout] == j)[0]
                if len(sel) == 0:
                    continue
                (wj, *_), hA, hB = fight_mod(st, pool, P, cardsA[sel, bout], cardsB[sel, bout], m, rng)
                bout_win[sel, bout] = wj
                hitA[sel, bout] = hA & (m["sign"] > 0)
                hitB[sel, bout] = hB & (m["sign"] > 0)
        return bout_win, hitA, hitB

    bw_s, hit_s, hb_s = play(smart, randB)
    bw_r, hit_r, _ = play(randA, randB)
    return dict(
        布阵方单场胜率=float(bw_s.mean()), 随手方单场胜率=float(bw_r.mean()),
        布阵方整局胜率=float((bw_s.sum(1) >= 2).mean()), 随手方整局胜率=float((bw_r.sum(1) >= 2).mean()),
        布阵方每局命中增益数=float(hit_s.sum(1).mean()), 随手方每局命中增益数=float(hit_r.sum(1).mean()),
        对手每局命中增益数=float(hb_s.sum(1).mean()),
        手牌至少一张可命中=float(hit_s.any(1).mean()),
    )


# ---------------------------------------------------------------- 输出
def table(pool, st, P, vals=None):
    w = weights()
    print("\n| ID | 类别 | 词条 | 触发条件 | 效果 | 抽中概率 | 卡池命中率 | 命中方胜率（无词条→有词条） |")
    print("|---|---|---|---|---|---|---|---|")
    for j, m in enumerate(MODS):
        v = None if vals is None else vals[j]
        if m["kind"] == "self":
            cover = f"{m['cond'](pool).mean():.1%}"
        else:
            rng = np.random.default_rng(0)
            n = len(st["hp"])
            a, b = rng.integers(0, n, 100000), rng.integers(0, n, 100000)
            cover = f"{m['cond'](st, a, b).mean():.1%}（对局）"
        base, wm = hit_rate(m, pool, st, P, v)
        print(f"| {m['id']} | {m['cat']} | {m['name']} *{m['en']}* | {m['trig']} | {fmt_effect(m, v)} | "
              f"{w[j]:.1%} | {cover} | {base:.0%} → {wm:.0%} |")


def show_global(g, title):
    print(f"\n=== {title} ===")
    print(f"同归于尽率 {g['同归于尽率']:.1%}  巨物胜中型 {g['巨物胜中型']:.1%}  中型胜掌心 {g['中型胜掌心']:.1%}  "
          f"掌心胜巨物(≥10倍) {g['掌心胜巨物(≥10倍)']:.1%}")
    print(f"1850 年后胜公元前 {g['1850后胜公元前']:.1%}  N 胜 UR {g['N胜UR']:.1%}")
    print("尺寸十分位胜率    ", " ".join(f"{x:.0%}" for x in g["尺寸十分位"]))
    print("绝对年代十分位胜率", " ".join(f"{x:.0%}" for x in g["年代十分位"]))
    ok = {k: ("✓" if sc.in_range(g, k) else "✗") for k in sc.TARGETS}
    print("目标达成：", ok)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--cards", required=True)
    ap.add_argument("--calibrate", action="store_true")
    ap.add_argument("--delta", type=float, default=HIT_DELTA)
    args = ap.parse_args()
    HIT_DELTA = args.delta
    pool = sc.load_cards(args.cards)
    P = sc.PRESETS["v2"]  # v2 的四个规则强度就是按有词条校准的（2026-11-18 起）
    st = sc.compute(pool, P)
    print(f"卡池 {len(st['hp'])} 张；词条 {len(MODS)} 个；命中方胜率目标 = 无词条时 ±{HIT_DELTA:.0%}")
    if args.calibrate:
        def cal_mods(P):
            for m in MODS:
                v = calibrate_mod(m, pool, st, P)
                if v is not None:
                    m["val"] = nice(m, v)
        cal_mods(P)                                   # ① 在原基础规则下定词条强度
        P = calibrate_base_with_mods(pool, st, P)     # ② 带词条重新校准四条基础规则
        cal_mods(P)                                   # ③ 再按新基础规则微调词条
        # 注：A2 校准落在 +1（+10 个百分点）和 +2（+20）之间，MODS 里人工定为 +2（照顾最弱年代档，与其他攻击词条一致）
        print("\n带词条校准后的基础规则：" + "  ".join(f"{k}={P[k]}" for k in ("giant_dr", "mid_bonus", "ab_scale", "init_p")))
        print("词条强度：" + "  ".join(f"{m['id']}={m['val']}" for m in MODS if m["val"] is not None))
    m0 = sc.metrics(pool, P)
    show_global(m0, "无词条（新手前 2 局）")
    table(pool, st, P)
    show_global(global_metrics(pool, st, P), "每个 Bout 都挂随机词条时（第 3 局起的实际体验）")
    r = match_sim(pool, st, P)
    print("\n=== Ban 1 Pick 3 整局（抽 5 ban 1、4 选 3，ban 前公布词条）：看词条布阵 vs 随手布阵（对手随手）===")
    print(f"单场胜率 布阵 {r['布阵方单场胜率']:.1%} / 随手 {r['随手方单场胜率']:.1%}；"
          f"整局（3 局 2 胜）胜率 布阵 {r['布阵方整局胜率']:.1%} / 随手 {r['随手方整局胜率']:.1%}")
    print(f"每局命中增益词条数 布阵 {r['布阵方每局命中增益数']:.2f} / 随手 {r['随手方每局命中增益数']:.2f}；"
          f"布阵方至少命中 1 个增益的局 {r['手牌至少一张可命中']:.0%}")
