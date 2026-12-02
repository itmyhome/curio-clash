#!/usr/bin/env python3
"""
sync_images_to_r2.py —— 将剩余 23,142 张大都会博物馆公有领域藏品图批量压缩为 WebP 并断点续传至 Cloudflare R2。

特点：
  - 自动扫描 public/data/meta_*.json，只处理尚未迁移到 R2 的藏品（img_ref 以 "m:" 开头）
  - 多线程并发下载 + 自动缩放（最长边 <= 720px）+ WebP 压缩（quality=82，单张约 25~45 KB）
  - 内置本地断点续传账本（.r2_sync_done.txt），中断重跑自动跳过已完成项
  - 支持两种上传通道：
      1) S3 API（推荐，极速并发）：需安装 boto3 并设置 R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY
      2) wrangler CLI 兜底（零额外密钥）：--mode wrangler（直接复用 npx wrangler login 会话）

示例：
  # 1. 先试跑 20 张验证链路：
  python3 scripts/sync_images_to_r2.py --bucket curio-media --limit 20

  # 2. 全量 16 并发上传（S3 API 模式，约 10~15 分钟完成全部 2.3 万张）：
  export R2_ACCOUNT_ID="你的AccountID"
  export R2_ACCESS_KEY_ID="你的R2_Access_Key"
  export R2_SECRET_ACCESS_KEY="你的R2_Secret_Key"
  python3 scripts/sync_images_to_r2.py --bucket curio-media --workers 16

  # 3. 全部传完后切全量 R2 路由并发布：
  python3 scripts/build_v1_catalog.py --all-on-r2
  npx wrangler pages deploy public --project-name=curio-phase0-test --branch=main
"""
import argparse
import concurrent.futures
import glob
import io
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
META_GLOB = os.path.join(ROOT, "public", "data", "meta_*.json")
MET_IMG_PREFIX = "https://images.metmuseum.org/CRDImages/"
CHECKPOINT_FILE = os.path.join(ROOT, ".r2_sync_done.txt")
FAILED_LOG_FILE = os.path.join(ROOT, ".r2_sync_failed.txt")

UA = "CurioClash-R2Sync/1.0 (+https://curio-phase0-test.pages.dev)"


def load_pending_cards():
    """扫描所有静态元数据分片，找出所有仍指向 Met 官网（m: 开头）的藏品。"""
    tasks = []
    for path in sorted(glob.glob(META_GLOB)):
        with open(path, "r", encoding="utf-8") as f:
            shard = json.load(f)
        for iid_str, row in shard.items():
            # row[11] 为 img_ref："" 表示已在 R2，m:xxx 表示 Met 官网路径
            img_ref = row[11] if len(row) > 11 else ""
            if img_ref and img_ref.startswith("m:"):
                tasks.append((int(iid_str), MET_IMG_PREFIX + img_ref[2:]))
    tasks.sort(key=lambda x: x[0])
    return tasks


def load_checkpoint(path):
    done = set()
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            for line in f:
                s = line.strip()
                if s.isdigit():
                    done.add(int(s))
    return done


def encode_safe_url(url):
    """对 Met 路径中包含空格或非 ASCII 字符的文件名做标准百分号编码，避免 urllib 报 control characters 错误。"""
    sp = urllib.parse.urlsplit(url)
    safe_path = urllib.parse.quote(sp.path, safe="/:%+@!$&'()*+,;=-._~")
    return urllib.parse.urlunsplit((sp.scheme, sp.netloc, safe_path, sp.query, sp.fragment))


def download_bytes(url, retries=3, timeout=18):
    safe_url = encode_safe_url(url)
    last_err = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(safe_url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                if resp.status == 200:
                    return resp.read()
                last_err = RuntimeError(f"HTTP {resp.status}")
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            last_err = e
        time.sleep(0.6 * (2 ** attempt))
    raise last_err or RuntimeError("Download failed")


def convert_to_webp(raw_bytes, max_dim=720, quality=82):
    from PIL import Image  # 延迟导入，仅在非 dry-run 时需要

    with Image.open(io.BytesIO(raw_bytes)) as img:
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGB")
        img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        img.save(out, format="WEBP", quality=quality, method=4)
        return out.getvalue()


def make_s3_client():
    import boto3
    from botocore.config import Config

    account_id = os.environ.get("R2_ACCOUNT_ID", "").strip()
    access_key = os.environ.get("R2_ACCESS_KEY_ID", "").strip()
    secret_key = os.environ.get("R2_SECRET_ACCESS_KEY", "").strip()
    if not (account_id and access_key and secret_key):
        raise RuntimeError(
            "缺少 R2 S3 密钥环境变量：请设置 R2_ACCOUNT_ID、R2_ACCESS_KEY_ID、R2_SECRET_ACCESS_KEY，或改用 --mode wrangler"
        )
    return boto3.client(
        "s3",
        endpoint_url=f"https://{account_id}.r2.cloudflarestorage.com",
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        region_name="auto",
        config=Config(max_pool_connections=64, retries={"max_attempts": 3}),
    )


def upload_via_wrangler(bucket, key, webp_bytes):
    with tempfile.NamedTemporaryFile(suffix=".webp", delete=False) as tf:
        tf.write(webp_bytes)
        tmp_path = tf.name
    try:
        cmd = [
            "npx",
            "wrangler",
            "r2",
            "object",
            "put",
            f"{bucket}/{key}",
            "--file",
            tmp_path,
            "--content-type",
            "image/webp",
            "--cache-control",
            "public, max-age=31536000, immutable",
            "--remote",
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=45)
        if res.returncode != 0:
            raise RuntimeError(res.stderr.strip() or res.stdout.strip() or "wrangler put failed")
    finally:
        try:
            os.remove(tmp_path)
        except OSError:
            pass


def main():
    parser = argparse.ArgumentParser(description="批量将 2.3 万张 Met 公有领域文物图转 WebP 并同步至 Cloudflare R2")
    parser.add_argument("--bucket", required=True, help="目标 Cloudflare R2 桶名称")
    parser.add_argument("--mode", choices=["s3", "wrangler", "local"], default="s3", help="上传模式：s3(推荐极速) / wrangler / local(仅本地压缩落盘)")
    parser.add_argument("--local-dir", default=os.path.join(ROOT, ".r2_webp_out"), help="mode=local 时的本地输出目录")
    parser.add_argument("--workers", type=int, default=12, help="并发线程数（s3 推荐 12~20，wrangler 推荐 4）")
    parser.add_argument("--max-dim", type=int, default=720, help="WebP 最长边像素（默认 720）")
    parser.add_argument("--quality", type=int, default=82, help="WebP 压缩质量（默认 82）")
    parser.add_argument("--limit", type=int, default=0, help="最多处理 N 张（0 表示全部，试跑可填 20）")
    parser.add_argument("--dry-run", action="store_true", help="仅统计待迁移数量，不下载也不上传")
    args = parser.parse_args()

    all_pending = load_pending_cards()
    done = load_checkpoint(CHECKPOINT_FILE)
    todo = [(iid, url) for iid, url in all_pending if iid not in done]

    print(f"扫描完成：Met 待迁移总计 {len(all_pending)} 张 | 断点已完成 {len(done)} 张 | 本次待处理 {len(todo)} 张")
    if args.limit > 0:
        todo = todo[: args.limit]
        print(f"按 --limit={args.limit} 截取，本次处理 {len(todo)} 张")

    if args.dry_run or not todo:
        print("Dry-run 结束或无待处理图片。")
        return

    # 预检依赖
    try:
        import PIL  # noqa: F401
    except ImportError:
        print("错误：未安装 Pillow，请先运行：pip3 install pillow", file=sys.stderr)
        sys.exit(1)

    s3 = None
    if args.mode == "s3":
        try:
            s3 = make_s3_client()
        except ImportError:
            print("错误：s3 模式需要 boto3，请先运行：pip3 install boto3（或改用 --mode wrangler）", file=sys.stderr)
            sys.exit(1)
    elif args.mode == "local":
        os.makedirs(os.path.join(args.local_dir, "webp"), exist_ok=True)

    lock = threading.Lock()
    ok_cnt = 0
    fail_cnt = 0
    total_bytes = 0
    t0 = time.time()

    def process_one(item):
        nonlocal ok_cnt, fail_cnt, total_bytes
        iid, url = item
        key = f"webp/{iid}.webp"
        try:
            raw = download_bytes(url)
            webp = convert_to_webp(raw, max_dim=args.max_dim, quality=args.quality)
            if args.mode == "s3":
                s3.put_object(
                    Bucket=args.bucket,
                    Key=key,
                    Body=webp,
                    ContentType="image/webp",
                    CacheControl="public, max-age=31536000, immutable",
                )
            elif args.mode == "wrangler":
                upload_via_wrangler(args.bucket, key, webp)
            else:
                out_path = os.path.join(args.local_dir, key)
                with open(out_path, "wb") as f:
                    f.write(webp)

            with lock:
                ok_cnt += 1
                total_bytes += len(webp)
                with open(CHECKPOINT_FILE, "a", encoding="utf-8") as cf:
                    cf.write(f"{iid}\n")
                if ok_cnt % 50 == 0 or ok_cnt == len(todo):
                    elapsed = max(0.1, time.time() - t0)
                    speed = ok_cnt / elapsed
                    mb = total_bytes / (1024 * 1024)
                    print(f"[进度 {ok_cnt + fail_cnt}/{len(todo)}] 成功 {ok_cnt} | 失败 {fail_cnt} | 速度 {speed:.1f} 张/秒 | 累计 {mb:.1f} MB")
        except Exception as exc:
            with lock:
                fail_cnt += 1
                with open(FAILED_LOG_FILE, "a", encoding="utf-8") as ff:
                    ff.write(f"{iid}\t{url}\t{exc}\n")

    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        list(pool.map(process_one, todo))

    elapsed = time.time() - t0
    print(f"\n同步结束！耗时 {elapsed:.1f}s | 成功 {ok_cnt} | 失败 {fail_cnt} | 总输出 {total_bytes / (1024 * 1024):.1f} MB")
    if fail_cnt:
        print(f"失败明细已写入 {FAILED_LOG_FILE}，直接重跑本脚本会自动续传重试。")
    elif len(done) + ok_cnt >= len(all_pending):
        print("\n🎉 全部 24,081 张藏品图已齐备 R2！接下来执行以下两条命令切换全量自有 CDN：")
        print("  python3 scripts/build_v1_catalog.py --all-on-r2")
        print("  npx wrangler pages deploy public --project-name=curio-phase0-test --branch=main")


if __name__ == "__main__":
    main()
