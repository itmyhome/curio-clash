# 《奇珍对撞 Curio Clash》V1.0 海外冷启动发布手册（Runbook）

- **日期**：2026-11-30
- **适用版本**：V1.0 Independent Game Edition（默认 `CURIO_EDITION="indie_v1"`）
- **验证状态**：全栈 E2E **54/54 PASS**（含暗夜博物馆 UI、无 Oopbuy/电商残留、动态绝对 OG 封面、5-KPI 漏斗与客户端异常埋点）
- **站点日历口径**：全站统一 UTC+8（日切 00:00，周切周一 00:00，月赛季每月 1 日 00:00）

---

## 1. 上线前已完成加固清单

| 模块 | 文件 | 加固内容 |
|---|---|---|
| 动态绝对 OG + 安全头 | `functions/_middleware.js` | 自动将首页 `og:image` / `twitter:image` 改写为当前域名绝对 `https://<domain>/og-home.png?v=3`，自动注入 `og:url` 与 `canonical`；全站附加 `nosniff` / `Referrer-Policy` / `Permissions-Policy`；对 `/admin.html`、`/phase0.html` 附加 `X-Robots-Tag: noindex, nofollow` |
| 爬虫索引控制 | `public/robots.txt` | 允许收录 `/` 及公开文物/分享落地页 `/c/`、`/t/`、`/g/`、`/r/`、`/room/`；禁止索引 `/admin.html`、`/phase0.html`、`/api/`、`/auth/` |
| 边缘缓存策略 | `public/_headers` | `/` 与 `/index.html` 设为 `max-age=0, must-revalidate`（新版本即时生效）；`/data/*`、`/og-home.png` 缓存 7 天；`/css/*`、`/js/*` 缓存 1 天（配合 `?v=indie3` 版本号）；后台页 `no-store` |
| 社交分享封面 | `public/og-home.png` | `1200×630` Dark Academia 暗夜博物馆主视觉封面（零电商、零 Pay-to-Win 卖点） |
| 5-KPI 种子验证看板 | `public/js/admin.js`、`public/admin.html` | `/admin.html` 顶部新增「V1.0 海外冷启动 · Phase 1 五大种子验证指标」实时看板（首局进入率、完赛率、次局连开率、分享率、D1 次留、前端异常数） |
| 文物图片源 | Cloudflare R2 (`pub-e18ef64379f94ee092e74c06a86f19ad.r2.dev`) | 24,067 / 24,081 张文物图已托管 R2 WebP，余 14 张自动回退 The Met 公有领域原图，无需额外配 `R2_BASE` 环境变量 |

---

## 2. 部署路径选择（二选一）

> **架构建议**：由于现有 `wrangler.toml` 绑定的是早期测试库 `curio-phase0-test` / `phase0_db`（含历史测试账号与旧版测试数据），海外正式冷启动**强烈推荐路径 A（独立全新生产项目 + 干净 D1 库）**，确保排行榜、每日特展和 5-KPI 漏斗数据 100% 纯净。若想最快上线验证，可选路径 B 原地升级。

### 路径 A：新建独立海外生产环境（推荐 · 数据最干净）

#### Step A1. 登录 Cloudflare（如尚未登录）
```bash
cd /Users/xiet/project/phase0-web
npx wrangler login
npx wrangler whoami
```

#### Step A2. 创建全新生产 D1 数据库并执行完整建表（`schema.sql` + `0007` ~ `0015`）
```bash
npx wrangler d1 create curio_clash_prod
```
> 记下输出中的 `database_id`（例如 `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`）。

顺序执行完整初始化脚本（**全新空库必须从 `schema.sql` 到 `0015` 严格按顺序跑完**）：
```bash
for f in \
  schema.sql \
  migrations/0007_v1_core.sql \
  migrations/0008_oopbuy_missions.sql \
  migrations/0009_duel_history.sql \
  migrations/0010_oopbuy_oauth_openid.sql \
  migrations/0011_leaderboard_indexes.sql \
  migrations/0012_duel_rooms.sql \
  migrations/0013_v13_v14_growth_boss_cup.sql \
  migrations/0014_economy_ledger_and_redemptions.sql \
  migrations/0015_v1_funnel_events.sql
do
  echo ">>> Executing $f ..."
  npx wrangler d1 execute curio_clash_prod --remote --file="$f"
done
```

#### Step A3. 创建 Cloudflare Pages 项目并绑定 D1 与环境变量
```bash
npx wrangler pages project create curio-clash-prod --production-branch=main
```
在 Cloudflare Dashboard 打开 **Workers & Pages → `curio-clash-prod` → Settings**：
1. **Bindings → D1 database binding（Production）**：
   - Variable name：`DB`
   - D1 database：`curio_clash_prod`
2. **Custom domains**：绑定你注册的海外域名（推荐 `playcurioclash.com` 或 `curioclash.gg`，同时建议把 `www.` 重定向到裸域）。
3. **Secrets（命令行写入强随机密钥）**：
   ```bash
   # 生成并写入 32 字节强随机 HMAC 签名密钥
   openssl rand -hex 32 | npx wrangler pages secret put MATCH_SECRET --project-name=curio-clash-prod

   # 设置高强度后台看板密码（自行保管，登录 /admin.html 用）
   npx wrangler pages secret put ADMIN_KEY --project-name=curio-clash-prod
   ```
4. **Environment variables（Production 明文变量，双保险显式锁定）**：
   - `CURIO_EDITION` = `indie_v1`
   - `ALLOW_TEST_MOCKS` = `0`
   - `PAID_SHOP_ENABLED` = `0`
   - `OOPBUY_INTEGRATION_ENABLED` = `0`

#### Step A4. 部署上线
> 若希望本地 `wrangler.toml` 也指向新生产库，可先备份或更新 `wrangler.toml` 中的 `name` / `database_name` / `database_id`；或者直接通过 Dashboard 绑定（Dashboard 绑定优先于 CLI 缺省配置）后执行：
```bash
npx wrangler pages deploy public --project-name=curio-clash-prod --branch=main
```

---

### 路径 B：原地升级现有 `curio-phase0-test`（最快上线）

> **重要警告**：根据 `docs/CurioClash_Release_Readiness_20261123.md` 记录，生产库 `phase0_db` (`22896f8b-5c87-4ec1-b3e2-1bf08a090e82`) 已迁移至 `0013`。**严禁重跑 `0007`~`0013`**（会触发 `ALTER TABLE` 重复列报错），**仅需补跑 `0014` 和 `0015`**！

#### Step B1. 备份时间点（D1 Time Travel）
```bash
cd /Users/xiet/project/phase0-web
npx wrangler d1 time-travel info phase0_db
```
> 记下返回的最新 `bookmark`，用于极端回滚。

#### Step B2. 补跑 `0014` 与 `0015` 迁移
```bash
npx wrangler d1 execute phase0_db --remote --file=migrations/0014_economy_ledger_and_redemptions.sql
npx wrangler d1 execute phase0_db --remote --file=migrations/0015_v1_funnel_events.sql
```
验证 `funnel_events` 和 `client_errors` 表已就绪：
```bash
npx wrangler d1 execute phase0_db --remote --command="SELECT name FROM sqlite_master WHERE type='table' AND name IN ('funnel_events','client_errors','economy_ledger','coupon_redemptions');"
```

#### Step B3. 核对密钥与关闭非 V1.0 开关
```bash
# 确认线上已存在 MATCH_SECRET 和 ADMIN_KEY（若未配则立即 put）
npx wrangler pages secret list --project-name=curio-phase0-test
```
在 Cloudflare Dashboard → `curio-phase0-test` → Settings → Environment variables（Production）确认：
- `CURIO_EDITION` = `indie_v1`（留空也默认 `indie_v1`，建议显式设置）
- `ALLOW_TEST_MOCKS` = `0`
- `PAID_SHOP_ENABLED` = `0`
- `OOPBUY_INTEGRATION_ENABLED` = `0`

#### Step B4. 发布部署
```bash
npx wrangler pages deploy public --project-name=curio-phase0-test
```

---

## 3. 上线后 6 项线上烟雾验证（必跑）

将下面 `DOMAIN` 替换为你绑定后的真实域名（如 `https://playcurioclash.com`）：

```bash
DOMAIN="https://playcurioclash.com"

# 1. 验证首页动态绝对 og:image、og:url、canonical 与安全响应头
curl -sSI "$DOMAIN/" | grep -iE "content-type|cache-control|x-content-type-options|referrer-policy"
curl -sS "$DOMAIN/" | grep -E "og:image|twitter:image|og:url|canonical"

# 2. 验证 robots.txt 与后台 noindex
curl -sS "$DOMAIN/robots.txt"
curl -sSI "$DOMAIN/admin.html" | grep -i "x-robots-tag"

# 3. 验证默认 V1.0 indie_v1 特性开关完全生效（is_indie_v1 必须为 true，oopbuy/paid_shop 为 false）
curl -sS -X POST "$DOMAIN/api/v1/session" -H "Content-Type: application/json" -d '{}' \
  | node -e 'const d = JSON.parse(require("fs").readFileSync(0,"utf8")); console.log({ edition: d.features?.edition, is_indie_v1: d.features?.is_indie_v1, oopbuy: d.features?.oopbuy_enabled, paid_shop: d.features?.paid_shop_enabled, dust: d.dust, crates_free: d.crates_free });'

# 4. 验证双核心排行榜接口（balatro_hand / blitz）
curl -sS "$DOMAIN/api/v1/leaderboard?board=blitz" | head -c 300 && echo ""
curl -sS "$DOMAIN/api/v1/leaderboard?board=balatro_hand" | head -c 300 && echo ""

# 5. 验证远程匿名埋点写入（200 OK）
curl -sS -X POST "$DOMAIN/api/v1/telemetry" -H "Content-Type: application/json" \
  -d '{"anon_id":"smoke_check_001","event":"page_open","mode":"indie_v1"}' && echo ""
```

6. **人工实机终检（2 分钟）**：
   - 打开 `https://<DOMAIN>/admin.html`，用 `ADMIN_KEY` 登录，确认顶部「V1.0 海外冷启动 · Phase 1 五大种子验证指标」卡片正常渲染且 `smoke_check_001` 已被统计。
   - 在 **Discord / X (Twitter) Card Validator / OpenGraph.xyz** 粘贴 `https://<DOMAIN>/`，确认展示 `1200×630` 暗夜博物馆封面大图与英文标题。
   - 用 iOS Safari / Android Chrome 打开首屏：玩一轮 **Midnight Appraisal**（10 秒猜年代/尺寸），再切到 **World Tour Run** 确认手机一屏无滚动、8 卡 2×4 布局完整、出牌后可正常生成 3:4 竖版战绩海报。

---

## 4. 海外冷启动推广文案包（EN-First，可直接复制发布）

> 建议按顺序错峰发布，方便在 `/admin.html` 观察不同渠道的漏斗表现：**Day 1** `Show HN` + `r/WebGames` → **Day 2** `r/indiegaming` + `itch.io` → **Day 3** `r/ArtHistory` / `r/Museum`。

### 4.1 Show HN（Hacker News）

- **Title**:
  `Show HN: Curio Clash – A zero-login museum roguelike built on 24,081 real Met artifacts`
- **First Comment (Author Story)**:
  > Hi HN! I built **Curio Clash** (`https://playcurioclash.com`), a free, 0% pay-to-win browser game powered by 24,081 public-domain artifacts from The Metropolitan Museum of Art's Open Access dataset.
  >
  > **How it plays (no account required):**
  > 1. **Midnight Appraisal** (10-second rapid-fire mode): You get two real artifacts side by side and have 10 seconds to judge which is older or physically larger. Push your streak or cash out before you miss.
  > 2. **World Tour Run** (Balatro-inspired museum deckbuilder): Build combo hands around real historical eras, materials, and regions (e.g., Dynasty sets, Bronze Age synergies, Monumental relics) with a deterministic **Daily Seed** so everyone plays the same starting hand each day.
  > 3. **Museum Vault & Trade**: Crack free daily crates, inspect real provenance dossiers (dates, dimensions, gallery wing, Met catalog links), and share 1-click trade/gift links.
  >
  > **Tech stack**: Vanilla ES modules + Cloudflare Pages Functions + Cloudflare D1 (SQLite) + Cloudflare R2 (WebP-optimized images for all 24k artifacts, ~100ms load). Zero tracking pixels, zero ads, zero wallet/login wall.
  >
  > Would love your feedback on the pacing of Midnight Appraisal and the balance of the World Tour combo multipliers!

### 4.2 Reddit — `r/WebGames`

- **Title**:
  `[HTML5] Curio Clash – 10-second artifact appraisal & Balatro-style museum deckbuilder using 24,081 real Met Museum pieces (no login, 0% P2W)`
- **Body**:
  > Hey r/WebGames! I just launched **Curio Clash**, a browser indie game built entirely from The Met's public-domain Open Access archive (24,081 real historical objects).
  >
  > - **Play instantly (desktop & mobile, zero login)**: `https://playcurioclash.com`
  > - **Midnight Appraisal**: Fast 10-second "which artifact is older / bigger?" streak challenge with unlimited free runs.
  > - **World Tour Run**: Roguelike hand-building mode with museum synergies (Era, Material, Region) + a shared **Daily Seed** challenge.
  > - **Archive Vault**: Collect real pieces with historical provenance notes and exportable 3:4 run posters.
  >
  > Built to play cleanly in one mobile screen without scrolling. Let me know what your highest Midnight Appraisal streak or World Tour single-hand score is!

### 4.3 Reddit — `r/ArtHistory` / `r/Museum`（文化科普向，避免硬广）

- **Title**:
  `I turned 24,081 public-domain artifacts from The Met into a free 10-second "which is older or bigger?" browser game`
- **Body**:
  > Sharing a side project I built for fellow museum nerds: **Curio Clash** (`https://playcurioclash.com`).
  >
  > Every single card is an actual object from The Met's Open Access collection with its real date, dimensions, culture, and gallery wing. The quick mode gives you 10 seconds to guess which of two artifacts is older or larger—turns out an Egyptian limestone relief and a 17th-century Japanese armor piece can really trip up your sense of scale!
  >
  > Free to play directly in the browser, no account needed. Curious which pairings surprise you the most.

### 4.4 itch.io 页面简介（HTML5 / External Link）

- **Short Tagline**:
  `24,081 real Met Museum artifacts. 10-second Midnight Appraisal + World Tour deckbuilder. 0% Pay-to-Win.`
- **Tags**: `Roguelike`, `Deckbuilding`, `Trivia`, `Educational`, `Browser`, `Card Game`, `Museum`, `Free`

---

## 5. Phase 1 种子验证判定标准（上线 7 天复盘）

在 `https://<DOMAIN>/admin.html` 跟踪 200~500 名海外自然访客的五大核心漏斗：

| 指标 | 计算口径（`funnel_events` 去重访客） | 达标线 | 未达标排查方向 |
|---|---|---|---|
| **首局进入率** | `run_start / visitors` | **≥ 65%** | 检查首屏加载速度、图片首帧延迟、Hero CTA 按钮是否首屏一触即开 |
| **首局完赛率** | `run_complete / run_start` | **≥ 55%** | 检查 10 秒倒计时是否过紧、World Tour 首次选牌引导是否清晰 |
| **次局连开率** | `started_2nd / completed_1st` | **≥ 40%** | 强化结算页 "One More Run" 反馈与差一点破纪录的张力 |
| **主动分享率** | `share_export / completed_1st` | **≥ 8%** | 优化 3:4 战绩海报与 "Beat my Daily Seed" 一键复制文案 |
| **D1 次日留存** | `跨天回访 / completed_1st` | **≥ 20%** | 放大每日特展 Daily Seed 同题竞技与 4 箱免费馆藏推进感 |
| **前端异常数** | `client_errors` 表记录数 | **= 0** | 查 D1 `SELECT * FROM client_errors ORDER BY id DESC LIMIT 20` 定位机型/浏览器报错 |
