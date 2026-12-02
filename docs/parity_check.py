#!/usr/bin/env python3
"""
parity_check.py —— 线上 JS 战斗（functions/api/_battle.js）与 Python 模拟器（sim_curio / sim_exhibits）的一致性测试

做法：从线上卡池（读 export_stats_v2.py 写进去的面板）随机抽对局，每局随机挂一个词条或不挂；
Python 和 Node 各跑一遍同样的对局，比较：
  ① 每局词条对双方是否生效 —— 必须逐局完全一致（触发条件的移植是否正确）
  ② 有区分度的胜率：三条克制边、同归率，以及每个词条“只有一方命中时命中方的胜率”
     —— 两边随机数不同，差异须在 4 个标准误以内
用法：python3 docs/parity_check.py [--n 400000]
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sim_curio as sc  # noqa: E402
import sim_exhibits as se  # noqa: E402

ROOT = os.path.join(HERE, "..")
CARDS = os.path.join(ROOT, "functions", "_data", "phase0_ready.json")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=400000)
    args = ap.parse_args()
    P = sc.PRESETS["v2"]
    pool = sc.load_cards(CARDS)
    rows = [c for c in json.load(open(CARDS, encoding="utf-8")) if c.get("playable")]
    assert len(rows) == len(pool["cm"])
    st = dict(
        hp=np.array([c["hp"] for c in rows], float), atk=np.array([c["atk"] for c in rows], float),
        crit=np.array([c["crit"] for c in rows]) / 100, cls=np.array([c["size_cls"] for c in rows]),
        S=np.log10(pool["cm"]), s=np.array([c["s_norm"] for c in rows]), a=np.array([c["a_norm"] for c in rows]),
        tier=pool["tier"], year=pool["year"],
    )
    rng = np.random.default_rng(7)
    n = len(rows)
    A, B = rng.integers(0, n, args.n), rng.integers(0, n, args.n)
    mod = rng.integers(-1, len(se.MODS), args.n)  # -1 = 不挂词条

    py_win, py_mut, py_hits = np.zeros(args.n, bool), np.zeros(args.n, bool), np.zeros(args.n, int)
    for j in range(-1, len(se.MODS)):
        sel = np.where(mod == j)[0]
        if j < 0:
            w, mu, *_ = sc.fight(st, A[sel], B[sel], P, rng)
        else:
            m = se.MODS[j]
            (w, mu, *_), hA, hB = se.fight_mod(st, pool, P, A[sel], B[sel], m, rng)
            py_hits[sel] = hA.astype(int) + 2 * hB.astype(int)
        py_win[sel], py_mut[sel] = w, mu

    with tempfile.TemporaryDirectory() as td:
        pairs, out = os.path.join(td, "pairs.json"), os.path.join(td, "out.json")
        json.dump(dict(A=A.tolist(), B=B.tolist(), mod=mod.tolist()), open(pairs, "w"))
        subprocess.run(["node", os.path.join(ROOT, "tests", "parity.mjs"), CARDS, pairs, out], check=True)
        js = json.load(open(out))

    hit_diff = int((np.array(js["hits"]) != py_hits).sum())
    js_win, js_mut = np.array(js["wins"], bool), np.array(js["mutuals"], bool)
    print(f"对局 {args.n:,}；词条生效判定不一致的对局：{hit_diff}")

    # 分组：每组给出“看 A 方是否赢”的选择器（翻转的组看 B 方）
    groups = [("同归于尽率（全部）", np.ones(args.n, bool), "mutual")]
    cls, S = st["cls"], st["S"]
    nomod = mod < 0
    for name, (ca, cb, ten) in sc.EDGES.items():
        sel = nomod & (cls[A] == ca) & (cls[B] == cb)
        if ten:
            sel &= (S[B] - S[A]) >= 1
        groups.append((f"{name}（无词条）", sel, "win"))
    for j, m in enumerate(se.MODS):
        groups.append((f"{m['id']} 只有 A 命中", (mod == j) & (py_hits == 1), "win"))
    print("| 组 | 局数 | Py | JS | 差 / 标准误 |")
    print("|---|---|---|---|---|")
    worst = 0.0
    for name, sel, kind in groups:
        pv = (py_mut if kind == "mutual" else py_win)[sel].mean()
        jv = (js_mut if kind == "mutual" else js_win)[sel].mean()
        k = int(sel.sum())
        z = (jv - pv) / np.sqrt(max(pv * (1 - pv), 1e-9) * 2 / k)
        worst = max(worst, abs(z))
        print(f"| {name} | {k:,} | {pv:.1%} | {jv:.1%} | {z:+.1f} |")
    ok = hit_diff == 0 and worst < 4
    print(f"\n最大偏差 {worst:.1f} 个标准误 → {'通过' if ok else '不通过'}")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
