#!/usr/bin/env python3
"""
export_stats_v2.py —— 把总案 v2 面板写进线上卡池 functions/_data/phase0_ready.json（依赖 sim_curio.py 和 numpy）

线上 JS 不再自己算面板，只读这里写进去的字段，所以面板公式只有 sim_curio.compute 一份。
  hp / atk     整数（稀有度不加成）
  crit         暴击率，百分数，保留 1 位小数（如 18.4 表示 18.4%）
  size_cls     0 掌心件 / 1 中型 / 2 巨物
  s_norm / a_norm  尺寸、年代归一化到 0–1（Bot 按词条布阵时粗估比较型词条用）
  playable     有尺寸且年份 ≤ 1900 才能上场；false 的卡不会被发到手里，hp/atk/crit 置为 null
尺寸和年代的归一化用全量卡池（--ref，默认 cards_master_clean.json）的 1% / 99% 分位，
这样以后扩大线上卡池时，同一张卡的面板不会变。

用法：
  python3 docs/export_stats_v2.py                       # 就地改写 functions/_data/phase0_ready.json
  python3 docs/export_stats_v2.py --dry-run             # 只打印统计，不写文件
"""
import argparse
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sim_curio as sc  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_CARDS = os.path.join(HERE, "..", "functions", "_data", "phase0_ready.json")
DEFAULT_REF = "/Users/xiet/project/relic-step0/cards_master_clean.json"


def playable(c, max_year=1900):
    return bool(c.get("max_dim_cm")) and c.get("year") is not None and int(c["year"]) <= max_year


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cards", default=DEFAULT_CARDS)
    ap.add_argument("--ref", default=DEFAULT_REF)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    P = sc.PRESETS["v2"]
    ref = sc.load_cards(args.ref)
    cards = json.load(open(args.cards, encoding="utf-8"))
    pool = sc.load_cards(args.cards)  # 与 playable 的筛选条件相同、顺序相同
    st = sc.compute(pool, P, ref=ref)

    rows = [c for c in cards if playable(c)]
    assert len(rows) == len(st["hp"]), (len(rows), len(st["hp"]))
    for c, hp, atk, crit, cls, sn, an in zip(rows, st["hp"], st["atk"], st["crit"], st["cls"], st["s"], st["a"]):
        c["hp"], c["atk"] = int(hp), int(atk)
        c["crit"] = round(float(crit) * 100, 1)
        c["size_cls"] = int(cls)
        c["s_norm"], c["a_norm"] = round(float(sn), 4), round(float(an), 4)
        c["playable"] = True
    for c in cards:
        if not playable(c):
            c.update(hp=None, atk=None, crit=None, size_cls=None, s_norm=None, a_norm=None, playable=False)

    hp = np.array([c["hp"] for c in rows])
    atk = np.array([c["atk"] for c in rows])
    crit = np.array([c["crit"] for c in rows])
    cls = np.bincount([c["size_cls"] for c in rows], minlength=3)
    print(f"{args.cards}: {len(cards)} 张，可上场 {len(rows)} 张（不可上场 {len(cards) - len(rows)} 张：缺尺寸或晚于 1900 年）")
    print(f"HP {hp.min()}–{hp.max()}  ATK {atk.min()}–{atk.max()}  CRIT {crit.min()}%–{crit.max()}%  "
          f"掌心/中型/巨物 {cls[0]}/{cls[1]}/{cls[2]}")
    if not args.dry_run:
        with open(args.cards, "w", encoding="utf-8") as f:
            json.dump(cards, f, ensure_ascii=False)
        print("已写入")


if __name__ == "__main__":
    main()
