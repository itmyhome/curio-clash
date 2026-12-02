# Curio Clash（奇珍对撞）

> **24,081 Real Met Museum Artifacts. Zero Login. 0% Pay-to-Win.**
> A zero-framework, serverless browser indie game combining **10-Second Midnight Appraisal** and a **Balatro-inspired World Tour Deckbuilder**, built on Cloudflare Pages Functions, D1 (SQLite), R2, and The Met Open Access (CC0) dataset.

- **Live Demo**：https://curio-phase0-test.pages.dev/
- **Video Demo (YouTube, 2:30)**：https://youtu.be/ntojZCRAfrA
- **License**：[MIT License](./LICENSE)
- **Default Edition**：`CURIO_EDITION="indie_v1"`（4 个核心入口：`Appraisal` / `World Tour` / `Exhibits` / `Rankings`，0 第三方追踪，全栈 **54/54 E2E PASS**）

### Quick Start & 54/54 Full-Stack E2E Tests (Zero Wrangler Required)

```bash
# Requires Node.js 22+ (uses built-in node:sqlite to simulate Cloudflare D1 atomic transactions)
node --experimental-sqlite --no-warnings --import ./tests/register-json.mjs tests/v1_e2e.mjs

# Start local full-stack preview server on http://localhost:8788
node --experimental-sqlite --no-warnings --import ./tests/register-json.mjs tests/dev-server.mjs 8788
```

### Core V1.0 Independent Game Highlights
- **Midnight Appraisal（午夜鉴宝）**：10-second server-enforced blind comparison (`older` or `physically larger`) sealed behind HMAC-SHA256 tokens; 3 daily ranked runs + unlimited free play.
- **World Tour Run（世界巡展）**：Museum roguelike deckbuilder (`Score = Appraisal × Hype`) with 10 curio hand recipes, 20 Curator's Relics, deterministic UTC+8 **Daily Seed**, and a mobile-locked `100dvh` 2×4 zero-scroll table.
- **Edge Engineering**：24,081 artifacts compressed into a **339 KB gzip** in-memory edge index + **4 KB `O(1)` player bitmap** + **24,067 WebP images on Cloudflare R2** + native D1 5-KPI launch telemetry (`/admin.html`).

---

## 历史完整功能与技术档案（V1.0 ~ V3.1 Full Mode 兼容参考）

> 下方为旧版 `CURIO_EDITION="full"` 模式兼容档案，默认 `indie_v1` 独立游戏版本已自动收口为核心 4 入口体验。

| 模块 | 说明 | 关键文件 |
| :--- | :--- | :--- |
| **🔨 3D 撬箱与 2.4 万图鉴** | 每日免费 4+2 木箱（保底伴生 +15/+40 金粉）、40 箱 UR 硬保底、3D 撬盖神光演出、4KB 位图存档、20 本 5 卡微型策展册、60 秒新手 3 步开荒引导条 | `public/js/crate_view.js`, `public/js/codex_view.js`, `functions/api/v1/crate-open.js` |
| **🏛️ 文物双语百科档案室** | 0ms 生成 2.4 万件文物中文品类、历史朝代锚点、生活化实物尺寸参照条 + The Met CC0 官方档案异步补全 | `public/js/artifact_dossier.js` |
| **🛠️ 镇馆精修与鉴评工坊 (V1.5)** | 1★→3★ 按稀有度分层升星、8 大文物灵魂词条与洗练、5 款 Oopbuy 跨境打包配件槽、1.0~10.0 权威封壳评级（黑标 10.0 保底 / 战损 1.0 孤品）+ 5 款 3D 全息镀层、乾隆式流转朱红鉴藏印、闲置卡捐赠融粉与 1200×675 炫耀海报 PNG | `functions/api/v1/workshop.js`, `functions/api/v1/_workshop_config.js`, `public/js/artifact_dossier.js`, `public/js/share_studio.js` |
| **⚔️ 展柜盲斗 2.0** | 10 卡分档上限展柜（`UR≤2/SSR≤2/SR≤4/R≤5/N≤5`）、两段式盲禁变阵、5 大羁绊、4 枚馆长暗招、服务端零剧透令牌、每日 150 金粉产出上限、持久战斗历史 | `public/js/duel_view.js`, `functions/api/v1/duel-*.js`, `functions/api/v1/_tactics.js` |
| **🔍 午夜鉴宝狂飙（10s 限时）** | 真文物比大小 / 比古老连胜挑战：每题 10 秒硬限时（服务端 12.5s 硬截止防查表）、盲态脱敏与服务端答案留存、揭晓态暂停计时看百科、禁偷看下一题撤退（`409 BLITZ_COMMITTED`） | `public/js/blitz_view.js`, `functions/api/v1/blitz.js`, `functions/api/v1/_blitz_config.js` |
| **🏰 闭馆夜巡 7 层爬塔** | 全库 2.4 万卡 3 选 1 轮抽 5 次（首轮必 UR）、血量跨层继承、7 件奇葩夜班圣物 Buff、每周通关 7F 送红木箱 + 150 金粉 | `public/js/gauntlet_view.js`, `functions/api/v1/gauntlet.js` |
| **⚡ 6 位码好友心理约战** | 建房生成 6 位码与 `/?room=XXXXXX` 深链（0 卡新友自动租借 5 卡）、同步防窥 Ban 1 + 4 卡顺位替补 + 暗招、双方按胜负独立公平发奖（胜 +60 / 负 +25） | `public/js/room_view.js`, `functions/api/v1/room.js`, `migrations/0012_duel_rooms.sql` |
| **👹 每日世界 Boss 共斗 (V1.4)** | 全服玩家每日合力围剿 1 件 50,000 HP 镇馆巨兽，7 天轮换弱点（`<10cm` 袖珍 / 公元前 / 亚洲丝路 / 冷兵器 / 乐器礼器 / N&R 草根逆袭）、屠龙伤害榜与全服击破宝箱 | `public/js/boss_view.js`, `functions/api/v1/boss.js`, `functions/api/v1/_boss_config.js` |
| **🏆 每周主题规则杯赛 (V1.4)** | 4 大主题周轮换（草根地摊杯 N/R Only、掌心暗器杯 `<20cm`、上古神仙杯、巨兽碰撞杯 `≥60cm`），0 门槛自动租借补卡、独立周榜与 3 胜里程碑 | `public/js/cup_view.js`, `functions/api/v1/cup.js`, `functions/api/v1/_cup_config.js` |
| **📅 7 日签到与任务中心** | 7 日累积签到（Day 3 红木箱 / Day 7 双红木大奖）、Oopbuy 逛商城 / 首单 `order.paid` / 国际包裹发货 `parcel.shipped` Webhook、多梯度真实优惠券码池（`$1` 300 金粉 / `$5` 1000 金粉） | `functions/api/v1/checkin.js`, `functions/api/v1/missions.js`, `functions/api/v1/dust-exchange.js`, `functions/api/v1/admin-coupons.js` |
| **🏆 全服 5 榜与赛季徽章** | 盲斗战神 / 鉴宝狂人 / 万珍图鉴 / 极限连胜 / 传奇拉新 Top 30、5 档赛季段位、6 枚成就徽章墙 | `functions/api/v1/leaderboard.js`, `public/js/leaderboard_view.js` |
| **🔗 Oopbuy OAuth 2.0 + SSO** | OAuth 2.0 + PKCE (`S256`) + PC/H5 静默免登 + App WebView JS Bridge + 游客 4KB 位图原子无损合并（冲突自动保档可重试） | `functions/api/v1/oopbuy-auth.js`, `public/js/oopbuy_sso.js`, `public/auth/oopbuy/callback/` |
| **📸 社交裂变与 Discord 播报** | 首页真文物 OG 卡片（`public/og-home.png`）、比例尺战报、热敏小票、开箱/鉴宝/封壳朱印 PNG 一键复制、`/r/` `/t/` `/g/` 动态落地页（支持闲置真卡 1 换 1 与流转叠印）、Discord Webhook 实时高光播报 | `public/js/share_studio.js`, `functions/api/v1/_discord.js`, `functions/r/`, `functions/t/`, `functions/g/` |
| **📊 运营增长看板与券池管理** | 受 `ADMIN_KEY` 保护的留存/拉新/Oopbuy 转化漏斗、14 日趋势监控与真实 `$1 / $5` 券码批量导入后台（`/admin.html`） | `public/admin.html`, `functions/api/v1/admin-stats.js`, `functions/api/v1/admin-coupons.js` |

---

## 二、目录结构

```text
phase0-web/
├── public/                    # 前端静态资源（零打包原生 ES Modules）
│   ├── index.html             # 主入口（含 Discord/Twitter OG 分享卡片配置）
│   ├── admin.html             # 运营增长数据看板 & Oopbuy 真实券码池批量导入后台（需 ADMIN_KEY）
│   ├── og-home.png            # 1200×630 首页真文物高清 OG 分享图
│   ├── auth/oopbuy/callback/  # Oopbuy OAuth 2.0 回调落地页
│   ├── css/app.css            # 桌面端 + 移动端竖屏（390×844）+ 5 款 3D 全息镀层与乾隆朱印样式
│   ├── data/                  # 30 个静态元数据分片（meta_00~29.json）与 summary
│   └── js/                    # 前端视图、音效、百科/精修工坊、晒图工作台与 OAuth SDK
├── functions/                 # Cloudflare Pages Functions（边缘 API 与动态路由）
│   ├── _data/                 # Worker 内存紧凑索引（catalog_compact.json）
│   ├── api/_battle.js         # v2 战斗核心与 18 个展台词条
│   ├── api/v1/                # 全部 V1.0–V1.5.1 REST API（乐观锁 + 冲突回滚 + 服务端零剧透）
│   ├── api/og/[code].js       # 动态服务端战报 og:image
│   ├── api/img/[iid].js       # 同源文物图片代理（保障 Canvas PNG 导出无 CORS 污染）
│   └── r/ t/ g/               # 群聊擂台 / 异步换卡 / 吐槽赠礼服务端落地页
├── migrations/                # D1 数据库增量迁移（0001 ~ 0013）
├── scripts/                   # 全量卡池编译、R2 WebP 并发同步与安全切图床脚本
├── tests/                     # 本地零依赖预览服（dev-server.mjs）与 24 场景全栈 E2E 测试
└── docs/                      # 完整游戏策划总案（GDD）、代码审查报告与战斗数值模拟器
```

---

## 三、本地开发与全栈测试

需要 Node.js 22+（内置 `node:sqlite`，无需安装 Wrangler 即可完整跑通全部后端 API 与数据库）。

### 1. 运行全栈 24 场景 E2E 回归与故障注入测试
```bash
node --experimental-sqlite --no-warnings --import ./tests/register-json.mjs tests/v1_e2e.mjs
```

### 2. 启动本地预览服务器
```bash
# 基础本地预览（本地非内存库自动启用隔离测试开关 ALLOW_TEST_MOCKS=1，默认端口 8788 或自定义 8789）
node --experimental-sqlite --no-warnings --import ./tests/register-json.mjs tests/dev-server.mjs 8789

# 本地开启模拟 Oopbuy IdP 联调 OAuth 2.0 完整回调链路
MOCK_OOPBUY_IDP=1 node --experimental-sqlite --no-warnings --import ./tests/register-json.mjs tests/dev-server.mjs 8789
```
打开 `http://localhost:8789/` 即可本地游玩；运营看板与券池导入访问 `http://localhost:8789/admin.html`（本地开发密钥：`local-admin-dev`）。

---

## 四、R2 全量图床同步与切换

```bash
# 1. 并发将剩余 Met 原图转 WebP 并断点续传至 R2（内置 .r2_sync_done.txt 账本）
export R2_ACCOUNT_ID="你的AccountID"
export R2_ACCESS_KEY_ID="你的R2_Access_Key"
export R2_SECRET_ACCESS_KEY="你的R2_Secret_Key"
python3 scripts/sync_images_to_r2.py --bucket 你的R2桶名 --workers 16

# 2. 按同步账本安全切换 public/data/meta_*.json 与前后端 R2_BASE（未入桶自动兜底，0 裂图）
python3 scripts/switch_to_r2.py --r2-base https://你的R2公开域名/webp
```
> **重要**：请在 Cloudflare R2 桶的 **Settings → CORS Policy** 中允许 `GET` / `HEAD` 跨域访问，以确保前端 Canvas 晒图 PNG 毫秒级直绘 R2 边缘图片。

---

## 五、生产环境部署（Cloudflare Pages + D1）

### 1. 数据库迁移（严格区分“已有生产库升级”与“全新空库建库”）

**① 从现有生产库（已迁移至 `0013`）升级至当前版本（推荐）：**
> **切勿**对已有库重跑早期 `0007`–`0013`（部分历史迁移包含 `ALTER TABLE ADD COLUMN`，重复执行会报错）。请先在 Cloudflare 控制台记录当前 D1 Time Travel 恢复点，再仅执行增量迁移 `0014`：
```bash
npx wrangler d1 execute phase0_db --remote --file=migrations/0014_economy_ledger_and_redemptions.sql
```

**② 全新独立预发 / 空库初始化（必须先建基础表 `schema.sql`，再按序执行 0007–0014）：**
```bash
npx wrangler d1 execute <YOUR_STAGING_DB> --remote --file=schema.sql
npx wrangler d1 execute <YOUR_STAGING_DB> --remote --file=migrations/0007_v1_core.sql
npx wrangler d1 execute <YOUR_STAGING_DB> --remote --file=migrations/0008_oopbuy_missions.sql
npx wrangler d1 execute <YOUR_STAGING_DB> --remote --file=migrations/0009_duel_history.sql
npx wrangler d1 execute <YOUR_STAGING_DB> --remote --file=migrations/0010_oopbuy_oauth_openid.sql
npx wrangler d1 execute <YOUR_STAGING_DB> --remote --file=migrations/0011_leaderboard_indexes.sql
npx wrangler d1 execute <YOUR_STAGING_DB> --remote --file=migrations/0012_duel_rooms.sql
npx wrangler d1 execute <YOUR_STAGING_DB> --remote --file=migrations/0013_v13_v14_growth_boss_cup.sql
npx wrangler d1 execute <YOUR_STAGING_DB> --remote --file=migrations/0014_economy_ledger_and_redemptions.sql
```

### 2. 生产环境变量清单（Cloudflare Pages Settings → Production / Preview 独立核对）
| 变量名 | 是否必填 | 说明 |
| :--- | :--- | :--- |
| `MATCH_SECRET` | **必填** | 32 位以上随机密钥，用于所有对局/鉴宝/任务/会话 HMAC-SHA256 签名 |
| `ADMIN_KEY` | **必填** | `/admin.html`、`/api/v1/admin-stats` 与 `/api/v1/admin-coupons` 管理鉴权密钥（未配置时服务端一律拒绝访问） |
| `PAID_SHOP_ENABLED` | 推荐设为 `0` | 默认 `0`（前后端同时关闭模拟付费商店，仅保留免费金粉兑换柜台与恢复码） |
| `ALLOW_TEST_MOCKS` | **生产勿设（默认 `0`）** | 仅在本地/隔离测试环境设为 `1`；生产环境保持未设置或 `0`，强制关闭模拟登录、模拟商店与无密 Webhook |
| `OOPBUY_INTEGRATION_ENABLED` | 纯玩法上线设为 `0` | 默认 `1`。纯玩法先对外上线时设为 `0`，前端隐藏未联调的主站绑定/任务/真券入口，后端同步关闭新发真券与主站浏览任务 |
| `COUPON_REDEMPTION_ENABLED` | 真券暂停设为 `0` | 独立真券停发总开关（默认 `1`）。设为 `0` 立即暂停新发 `$1/$5` 真券，同时**已发真券的核销与退款 Webhook 仍正常结算** |
| `STRICT_ARCADE_TIMING` | 推荐设为 `1` | 生产开启后对街机/弹珠台结算追加最小游玩时长防作弊拦截 |
| `OOPBUY_CLIENT_ID` / `OOPBUY_CLIENT_SECRET` | 联运必填 | Oopbuy 正式 OAuth 2.0 客户端凭证 |
| `OOPBUY_AUTH_BASE_PC` / `OOPBUY_AUTH_BASE_H5` / `OOPBUY_API_BASE` | 联运必填 | Oopbuy 正式授权页与服务端换 Token 地址 |
| `OOPBUY_WEBHOOK_SECRET` | 联运必填 | `POST /api/v1/webhook/oopbuy`（`order.paid` / `parcel.shipped` / `coupon.redeemed` / `coupon.refunded`）HMAC-SHA256 验签密钥 |
| `DISCORD_WEBHOOK_URL` | 可选 | Discord 官方频道 Webhook 地址，配置后自动实时推送全服高光捷报 |
| `R2_BASE` | 可选 | 覆盖默认 R2 图床前缀（如 `https://img.你的域名.com/webp`） |

### 3. 一键发布生产
> **首次启用全站 UTC+8 日界线窗口**：建议安排在 **UTC+8 08:00 至 23:59** 内发布（与旧 UTC 日键重合），发布后观察首个 UTC+8 00:00 日切。
```bash
npx wrangler pages deploy public --project-name=curio-phase0-test --branch=main
```

---

## 六、相关文档导航

- **文档总索引与四阶段路线图（优先阅读）**：[docs/README.md](docs/README.md)
- **正式上线核对总清单**：[docs/CurioClash_Release_Readiness_20261123.md](docs/CurioClash_Release_Readiness_20261123.md)
- **金粉获取与兑换运营方案**：[docs/CurioClash_GoldDust_Operations_Plan_20261123.md](docs/CurioClash_GoldDust_Operations_Plan_20261123.md)
- **Oopbuy 真券预发联调手册**：[docs/CurioClash_V312_Oopbuy_Staging_Test_20261123.md](docs/CurioClash_V312_Oopbuy_Staging_Test_20261123.md)
- **版本变更记录与迁移顺序**：[PATCH_NOTES.md](PATCH_NOTES.md)
- **完整游戏策划总案（Master GDD）**：[docs/curio_clash_game_design_v1.md](docs/curio_clash_game_design_v1.md)
