#!/usr/bin/env python3
"""
sim_coverage.py —— 对比三种“提高展台词条命中面”的办法，看布阵价值能涨多少（依赖 sim_curio.py / sim_exhibits.py）

旧规则：双方各抽 4 张 → 随手 ban 对手 1 张 → 剩 3 张全上，只能决定顺序；词条 ban 之后才公布。
2026-11-18 起正式规则为 A+B（抽 5 ban 1、4 选 3，ban 前公布词条）。
  A. 手牌多抽 1 张：抽 5 ban 1，剩 4 张选 3 张上场
  B. ban 之前先公布词条：可以 ban 掉对手最能吃到词条的那张
  C. 放宽触发条件：命中率低的自身型词条把门槛放宽（见 RELAX），强度按 +15 个百分点重新校准
以及组合。布阵方只按词条选卡、排卡（不看面板强弱），对手全程随手。

用法：python3 sim_coverage.py --cards cards_master_clean.json
"""
import argparse
import copy

import numpy as np

import sim_curio as sc
import sim_exhibits as se

# 放宽版触发条件：id → (新触发说明, 新条件)
RELAX = {
    "S1": ("尺寸 < 10 cm", lambda p: p["cm"] < 10),
    "S2": ("尺寸 ≥ 60 cm（即巨物）", lambda p: p["cm"] >= 60),
    "A1": ("公元 500 年以前", lambda p: p["year"] < 500),
    "A2": ("1800–1900 年", lambda p: p["year"] >= 1800),
    "A4": ("年份是整五十", lambda p: p["year"] % 50 == 0),
    "D4": ("Photographs / Drawings and Prints（纸上作品）",
           lambda p: np.isin(p["dept"], ["Photographs", "Drawings and Prints"])),
}


def relaxed_mods(pool, st, P):
    ML = copy.deepcopy(se.MODS)
    for m in ML:
        if m["id"] in RELAX:
            m["trig"], m["cond"] = RELAX[m["id"]]
            m["val"] = se.nice(m, se.calibrate_mod(m, pool, st, P))
    return ML


def with_mods(ML, fn, *a, **kw):
    old = se.MODS
    se.MODS = ML
    try:
        return fn(*a, **kw)
    finally:
        se.MODS = old


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--cards", required=True)
    ap.add_argument("--n", type=int, default=100000)
    args = ap.parse_args()
    pool = sc.load_cards(args.cards)
    P = sc.PRESETS["v2"]
    st = sc.compute(pool, P)

    R = relaxed_mods(pool, st, P)
    print("放宽版词条：")
    for m0, m in zip(se.MODS, R):
        if m["id"] in RELAX:
            c0, c1 = m0["cond"](pool).mean(), m["cond"](pool).mean()
            print(f"  {m['id']} {m0['trig']} → {m['trig']}：命中率 {c0:.1%} → {c1:.1%}，"
                  f"强度 {se.fmt_effect(m0)} → {se.fmt_effect(m)}")
    g = with_mods(R, se.global_metrics, pool, st, P)
    ok = all(sc.in_range(g, k) for k in sc.TARGETS)
    print(f"放宽版每场挂词条：同归 {g['同归于尽率']:.1%}  三边 {g['巨物胜中型']:.1%} / {g['中型胜掌心']:.1%} / "
          f"{g['掌心胜巨物(≥10倍)']:.1%}  六项目标 {'全部达标' if ok else '有未达标'}")

    variants = [
        ("旧规则（抽 4 ban 1，ban 后公布）", dict(hand=4, reveal=False), None),
        ("A 手牌 5 张", dict(hand=5, reveal=False), None),
        ("B ban 前公布词条", dict(hand=4, reveal=True), None),
        ("C 放宽触发条件", dict(hand=4, reveal=False), R),
        ("A+B（正式规则）", dict(hand=5, reveal=True), None),
        ("A+C", dict(hand=5, reveal=False), R),
        ("B+C", dict(hand=4, reveal=True), R),
        ("A+B+C", dict(hand=5, reveal=True), R),
    ]
    print("\n| 方案 | 布阵方单场 | 布阵方整局 | 布阵方命中增益 / 局 | 随手方命中增益 / 局 | 对手命中增益 / 局 | 至少命中 1 个 |")
    print("|---|---|---|---|---|---|---|")
    for name, kw, ML in variants:
        r = se.match_sim(pool, st, P, N=args.n, mods_list=ML, **kw)
        print(f"| {name} | {r['布阵方单场胜率']:.1%} | {r['布阵方整局胜率']:.1%} | {r['布阵方每局命中增益数']:.2f} | "
              f"{r['随手方每局命中增益数']:.2f} | {r['对手每局命中增益数']:.2f} | {r['手牌至少一张可命中']:.0%} |")
