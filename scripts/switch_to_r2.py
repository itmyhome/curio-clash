#!/usr/bin/env python3
"""
switch_to_r2.py —— 安全将 public/data/meta_*.json 与前后端 R2 图床地址切换至 Cloudflare R2。

核心安全保障：
  1. 严格读取 .r2_sync_done.txt，仅将「已确认成功上传至 R2」的藏品置为 ""（走 R2/{iid}.webp），
     尚未上传或失败的藏品保留 Met 原图兜底（且自动编码空格），确保线上 0 个 404 裂图！
  2. 支持传入 --r2-base https://你的R2公开域名/webp，一键同步更新：
       - public/js/api.js (R2_BASE)
       - functions/api/v1/_catalog.js (DEFAULT_R2_BASE)
       - functions/api/_shared.js (R2_BASE)
"""
import argparse
import glob
import json
import os
import re
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
META_GLOB = os.path.join(ROOT, "public", "data", "meta_*.json")
CHECKPOINT_FILE = os.path.join(ROOT, ".r2_sync_done.txt")

R2_BASE_TARGETS = [
    (os.path.join(ROOT, "public", "js", "api.js"), r'(export const R2_BASE = )"[^"]+";'),
    (os.path.join(ROOT, "functions", "api", "v1", "_catalog.js"), r'(export const DEFAULT_R2_BASE = )"[^"]+";'),
    (os.path.join(ROOT, "functions", "api", "_shared.js"), r'(export const R2_BASE = )"[^"]+";'),
]


def load_done_ids(path):
    done = set()
    if not os.path.exists(path):
        return done
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            s = line.strip()
            if s.isdigit():
                done.add(int(s))
    return done


def update_r2_base_url(new_base):
    clean = new_base.rstrip("/")
    if not clean.startswith("https://"):
        raise ValueError("--r2-base 必须以 https:// 开头，例如 https://pub-xxxx.r2.dev/webp")
    for file_path, pattern in R2_BASE_TARGETS:
        with open(file_path, "r", encoding="utf-8") as f:
            content = f.read()
        updated, count = re.subn(pattern, rf'\1"{clean}";', content, count=1)
        if count != 1:
            raise RuntimeError(f"未能定位 R2_BASE 常量：{file_path}")
        with open(file_path, "w", encoding="utf-8") as f:
            f.write(updated)
        print(f"  已更新 R2_BASE -> {clean} ({os.path.relpath(file_path, ROOT)})")


def main():
    parser = argparse.ArgumentParser(description="按 R2 同步账本安全切换图床路由（0 裂图）")
    parser.add_argument("--r2-base", default="", help="可选：替换为新的 R2 公开图床前缀（如 https://img.yourdomain.com/webp）")
    parser.add_argument("--force-all", action="store_true", help="强制将全部 24,081 张均切为 R2（仅在你确认 0 失败时使用）")
    args = parser.parse_args()

    done = load_done_ids(CHECKPOINT_FILE)
    if not args.force_all and not done:
        raise SystemExit(f"未找到有效同步记录：{CHECKPOINT_FILE}")

    if args.r2_base:
        print("1. 正在更新前后端 R2 图床域名配置…")
        update_r2_base_url(args.r2_base)

    total = 0
    already_r2 = 0
    switched = 0
    kept_fallback = 0

    for path in sorted(glob.glob(META_GLOB)):
        with open(path, "r", encoding="utf-8") as f:
            shard = json.load(f)
        changed = False
        for iid_str, row in shard.items():
            total += 1
            if len(row) <= 11:
                continue
            ref = row[11]
            if not ref:
                already_r2 += 1
                continue
            iid = int(iid_str)
            if args.force_all or iid in done:
                row[11] = ""
                switched += 1
                changed = True
            else:
                # 保留尚未同步成功的卡片走 Met 原图兜底，同时把路径里的空格转义为 %20 防止浏览器/代理异常
                if ref.startswith("m:") and " " in ref:
                    row[11] = "m:" + urllib.parse.quote(ref[2:], safe="/:%+@!$&'()*+,;=-._~")
                    changed = True
                kept_fallback += 1
        if changed:
            with open(path, "w", encoding="utf-8") as f:
                json.dump(shard, f, ensure_ascii=False, separators=(",", ":"))

    total_on_r2 = already_r2 + switched
    pct = (total_on_r2 / total * 100.0) if total else 0.0
    print(f"2. 元数据分片切换完成：总计 {total} 张")
    print(f"   - 原已走 R2：{already_r2} 张")
    print(f"   - 本次新切 R2：{switched} 张")
    print(f"   - R2 覆盖总数：{total_on_r2} / {total} ({pct:.2f}%)")
    print(f"   - 保留 Met 原图兜底（防 404 裂图）：{kept_fallback} 张")


if __name__ == "__main__":
    main()
