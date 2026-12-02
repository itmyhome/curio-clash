# Curio Clash（奇珍对撞）版本更新日志（Patch Notes）

## v1.5.1（2026-11-22）：单卡深度精修与鉴评工坊 + 经济风控平衡补丁 + `CC-01~09` 全量安全与一致性加固

### 生产部署顺序
1. **D1 数据库迁移**（确保已按顺序执行 `0007` 至 `0013` 迁移）：
   ```bash
   npx wrangler d1 execute phase0_db --remote --file=./migrations/0012_duel_rooms.sql
   npx wrangler d1 execute phase0_db --remote --file=./migrations/0013_v13_v14_growth_boss_cup.sql
   ```
2. **发布至 Cloudflare Pages 生产环境**：
   ```bash
   npx wrangler pages deploy public --project-name=curio-phase0-test --branch=main
   ```
3. **生产环境变量核对**：
   - 必填：`MATCH_SECRET`（32 位以上随机密钥）、`ADMIN_KEY`（`/admin.html` 与 `/api/v1/admin-*` 鉴权密钥，未配置时服务端一律拒绝访问）
   - 生产安全开关：`PAID_SHOP_ENABLED=0`（默认关闭模拟付费商店）、**切勿设置 `ALLOW_TEST_MOCKS`**（默认关闭一切模拟发权、模拟登录与无密回调）
   - Oopbuy 正式联运：`OOPBUY_CLIENT_ID`、`OOPBUY_CLIENT_SECRET`、`OOPBUY_AUTH_BASE_PC`、`OOPBUY_AUTH_BASE_H5`、`OOPBUY_API_BASE`、`OOPBUY_WEBHOOK_SECRET`
   - Discord 捷报广播（可选）：`DISCORD_WEBHOOK_URL`

### 本版核心新增与加固
- **🛠️ V1.5 镇馆精修与鉴评工坊（`functions/api/v1/workshop.js` + `functions/api/v1/_workshop_config.js` + `public/js/artifact_dossier.js`）**：
  - **1★ → 3★ 按稀有度分层精修升星**：优先 **0 金粉免费消耗同款重复卡**，否则按稀有度消耗修复金粉（`N: 35/70` · `R: 45/90` · `SR: 75/150` · `SSR: 120/240` · `UR: 180/360`）；2★ 享 `HP+6% / ATK+1` 并解锁 **8 大文物灵魂词条**（古董威压、易碎反伤、青铜回响、丝路微步、镇馆锋芒、蚁噬巨象、千年包浆、出土寒光），3★ 满星享 `HP+12% / ATK+2 / 暴击+4%` 且词条晋升为**【3★大师级】**；支持 `35 金粉` 重铸必出新词条；
  - **📦 Oopbuy 跨境打包战术配件槽**：每张卡可花费 `50 金粉` 挂载 1 件打包配件（双层气泡膜首回合减伤 45%、特快优先贴纸首回合必先手、30 倍鉴宝放大镜、免熏蒸加固木架、工业防潮干燥剂），在盲斗、约战房、主题杯赛与世界 Boss 中全面生效；
  - **🏛️ 1.0~10.0 权威封壳评级 & 5 款 3D 全息镀层**：首次送检（`150 金粉`）生成全服唯一永久钢印流水号（`#00001`）与居中/棱角/边缘/表面 4 维子分，支持重评（`80 金粉`，**第 4 次重评 100% 必出黑标 10.0 硬保底**）冲击 **🏆 黑标 10.0（传世神品）** 或 **💀 战损 1.0（出土孤品）**；内置 5 款 GPU/CSS 3D 闪卡镀层（全息彩虹、金缮流光、修复室紫外X光、黑曜石暗金、防盗红外激光）；
  - **🏮「乾隆式」流转鉴藏朱红印章链 & 1200×675 炫耀海报**：每张卡首次免费钤盖 2~6 字个人朱红藏家印（朱文方印 / 白文方印 / 乾隆御览圆印）；通过 `/t/` 换卡或 `/g/` 赠礼流转时**自动继承并叠加上一任藏家印章**；支持 `openSlabFlexModal` 一键导出 `1200×675` 封壳与朱印高清 PNG 海报。
- **⚖️ V1.5.1 经济模型与数值平衡补丁**：
  - **盲斗日产出封顶**：`duel-resolve.js` 新增每日盲斗金粉上限 `150 金粉/天`（超限后可无限冲连胜榜，不再无限产粉）；
  - **真券防脚本活跃门槛**：`$1 破冰券（300 金粉）` 需绑号且满足 `完赛 ≥1 局 / 签到 ≥2 天 / 藏品 ≥25 张` 之一；`$5 运费券（1000 金粉）` 需绑号且满足 `完赛 ≥3 局 / 签到 ≥3 天 / 藏品 ≥25 张` 之一（未达标返回 `403 COUPON_ACTIVITY_REQUIRED`）；
  - **盘活 24,081 超大卡池循环**：开普通木箱保底伴生 **`+15 金粉`**（红木箱 **`+40 金粉`**）；解放 `/t/` 馆际换卡支持未上阵展柜的闲置真卡 1 换 1 转移所有权（保底留 10 张出战卡）；工坊新增 **「♻️ 捐赠闲置卡 / 分解重复卡」** 按钮；
  - **战斗生命加成防膨胀 + 高阶人机动态镜像**：`_tactics.js` 将所有百分比生命加成改为**加法汇总并以 `1.65×` 封顶**；玩家高连胜或对阵 `archivist` 大师 Bot 时，Bot 动态镜像对等星级与配件。
- **🛡️ `CC-01` ~ `CC-09` 代码审查全量安全与资产一致性加固**：
  - `CC-01 (P0)`：生产环境默认关闭模拟商店发权、模拟登录、无密 Webhook 与无 `ADMIN_KEY` 的运营接口；
  - `CC-02 (P1)`：游客档合并至云档时严格先保存云档，写库冲突自动回滚绑号奖励记录并完整保留游客档（`409 MERGE_CONFLICT_RETRYABLE`），支持幂等重试；
  - `CC-03 (P1)`：换卡发起、撤回与成交记录精确托管来源（`social_escrow`），任一环节写库失败均自动回滚双方库存与 `social_links` 状态；
  - `CC-04 (P1)`：Webhook 先推进任务进度成功再写去重表；任务领奖写库冲突自动将 `user_missions` 回滚为 `CLAIMABLE`；
  - `CC-05 (P1)`：真券兑换严格区分库存为空（`409 COUPON_OUT_OF_STOCK`）与查库异常（`500 COUPON_DB_ERROR`），缺货绝不扣金粉、不占周额度、不发模拟券；
  - `CC-06 (P1)`：午夜鉴宝未揭晓答案与盲斗未揭晓 Bot 阵容/暗招完全留存服务端，客户端签名令牌解码后零剧透；
  - `CC-07 (P2)`：6 位码好友约战房结算时为房主与客方分别按各自胜负发放金粉（胜 `+60` / 负 `+25`），与提交先后顺序无关；
  - `CC-08 (P2)`：Oopbuy OAuth 响应缺失 `isNewUser` 时严格默认判为老用户（`is_new: false`）；
  - `CC-09 (P2)`：`public/js/social_view.js` 发起与接单换卡页同步开放未上阵闲置真卡，前后端规则完全一致。

---

## v1.3 – v1.4（2026-11-21 ~ 2026-11-22）：10 秒防作弊限时鉴宝 + 世界 Boss 全服共斗 + 每周主题规则杯赛 + 真实多梯度券码池与发货 Webhook

- **⏱️ 午夜鉴宝狂飙 10 秒防作弊硬限时（`functions/api/v1/blitz.js` + `public/js/blitz_view.js`）**：
  - 每题前端 10 秒实时倒计时条（`<=3.5s` 红光脉冲警示，归零自动提交超时）+ 服务端 `12.5s` 硬截止时间戳校验；
  - 拆分为「10s 计时答题 (`stage: "question"`) → 不计时揭晓看百科与抉择 (`stage: "decision"`)」两阶段，一旦点击进入下一题再调撤退直接返回 `409 BLITZ_COMMITTED`。
- **👹 每日镇馆世界 Boss 全服共斗（`migrations/0013_v13_v14_growth_boss_cup.sql` + `functions/api/v1/boss.js` + `public/js/boss_view.js`）**：
  - 全服玩家每日共享讨伐 1 件 50,000 HP 镇馆巨兽，7 天轮换弱点规则（袖珍刺客 `<10cm` `2.2×`、公元前老古董 `1.9×`、丝路亚洲/伊斯兰 `1.9×`、冷兵器 `1.9×`、乐器礼器 `2.0×`、草根 N/R 卡 `2.1×`、维多利亚时代 `1.9×`）；含个人伤害里程碑、Top 15 屠龙榜与全服击破宝箱。
- **🏆 每周主题规则杯赛（`functions/api/v1/cup.js` + `public/js/cup_view.js`）**：
  - 每周自动轮换 4 大特殊规则（草根地摊杯 N/R Only、掌心暗器杯 `<20cm`、上古神仙杯、巨兽碰撞杯 `≥60cm`），藏品不足 3 张自动配发免费租借卡，含独立周积分榜与 3 胜里程碑（`+1 免费木箱 + 80 金粉`）。
- **🎟️ 真实 Oopbuy 多梯度券码池 & 国际包裹发货 Webhook & Discord 捷报广播**：
  - 金粉兑换柜台新增 **`300 金粉兑 $1 Oopbuy 质检/无门槛小额破冰券`** 与 **`1000 金粉兑 $5 国际运费券`**；`/admin.html` 新增真实券码批量粘贴导入与库存监控面板（`functions/api/v1/admin-coupons.js`）；
  - Webhook 新增 `parcel.shipped` 国际转运包裹发货事件，自动点亮「✈️ 跨洋空运红木箱 + 150 金粉」任务；
  - 新增 `functions/api/v1/_discord.js` 基于 `waitUntil` 异步向 Discord 官方频道推送全服 UR 开箱、黑标 10.0 评级、鉴宝 10 连胜、擂台攻破与世界 Boss 击杀捷报。

---

## v1.2（2026-11-21）：全量 R2 极速图床 + 文物双语百科档案室 + 三大高能新玩法 + 7 日签到 + 全服排行榜与 DC 真文物分享卡

### 生产部署顺序
1. **D1 数据库迁移**（按顺序执行尚未跑过的迁移文件，重复列/已存在表可忽略）：
   ```bash
   npx wrangler d1 execute phase0_db --remote --file=./migrations/0007_v1_core.sql
   npx wrangler d1 execute phase0_db --remote --file=./migrations/0008_oopbuy_missions.sql
   npx wrangler d1 execute phase0_db --remote --file=./migrations/0009_duel_history.sql
   npx wrangler d1 execute phase0_db --remote --file=./migrations/0010_oopbuy_oauth_openid.sql
   npx wrangler d1 execute phase0_db --remote --file=./migrations/0011_leaderboard_indexes.sql
   npx wrangler d1 execute phase0_db --remote --file=./migrations/0012_duel_rooms.sql
   ```
2. **全量 R2 图床补传与安全切换**（已完成 2.4 万张同步）：
   ```bash
   python3 scripts/sync_images_to_r2.py --bucket <你的R2桶名> --workers 16
   python3 scripts/switch_to_r2.py --r2-base https://<你的R2公开域名>/webp
   ```
3. **发布至 Cloudflare Pages 生产环境**：
   ```bash
   npx wrangler pages deploy public --project-name=curio-phase0-test --branch=main
   ```
4. **生产环境变量核对**（Cloudflare Dashboard → Pages → Settings → Environment variables）：
   - 必填：`MATCH_SECRET`（32 位以上随机密钥）、`ADMIN_KEY`（运营看板密钥）
   - 放量推荐：`PAID_SHOP_ENABLED=0`（隐藏模拟现金商品，仅保留免费金粉兑换柜台与恢复码）
   - Oopbuy OAuth 2.0 生产对接：`OOPBUY_CLIENT_ID`、`OOPBUY_CLIENT_SECRET`、`OOPBUY_AUTH_BASE_PC`、`OOPBUY_AUTH_BASE_H5`、`OOPBUY_API_BASE`、`OOPBUY_WEBHOOK_SECRET`（线上切勿开启 `MOCK_OOPBUY_IDP`）

### 本版核心新增与升级
- **🏛️ 文物双语百科档案室（`public/js/artifact_dossier.js`）**：
  - 0ms 瞬时覆盖全库 24,081 件真文物：内置 100+ 博物馆器型中英词表、历史东西方朝代坐标、生活化实物尺寸参照条（对比硬币/手机/175cm 保安）、战斗定位与羁绊位掩码解码；
  - 打开弹窗后静默联网拉取 The Met 公开 CC0 API 补充官方材质/产地/朝代/展厅号，并附直达大都会官网原档外链；已全站接入图鉴、开箱、展柜、午夜鉴宝与约战房。
- **🔍 玩法 1 · 午夜鉴宝狂飙（`functions/api/v1/blitz.js` + `public/js/blitz_view.js`）**：
  - 比实物大小 / 比历史古老的 Push-Your-Luck（见好就收）连胜挑战：盲态接口严格剥离尺寸与年代防抓包，HMAC 令牌 + `active_step` 步进防重放；
  - 每日 3 轮免费，奖池随连胜暴涨（`10 → 22 → 38 → 60 → 90 → 130 → 180 → 240 → 320 → 420+ 金粉`），首达 5 连胜送 `+1 免费木箱`、10 连胜送 `+1 红木精选箱`；
  - 内置 `openBlitzFlexModal()` 一键生成 `1200×675` 鉴宝连胜/翻车名场面 PNG 发 Discord，并同步新增全服第 5 榜 **「🔍 鉴宝狂人榜」**。
- **🏰 玩法 3 · 闭馆夜巡 7 层 Roguelike 轮抽爬塔（`functions/api/v1/gauntlet.js` + `public/js/gauntlet_view.js`）**：
  - 零收藏门槛开局全库 2.4 万真文物 3 选 1 轮抽 5 次（首轮必出 UR）；血量跨层继承、每破一层 3 选 1 奇葩夜班圣物（保安手电、502 强力胶复活、劣质皮尺将 Boss 缩至 1.5cm、UR 急援等）；每周前 2 次通关第 7 层爆 `+1 红木箱 + 150 金粉`，进度自动云端持久化。
- **⚡ 玩法 4 · 6 位房间码 DC 好友双人心理约战房（`migrations/0012_duel_rooms.sql` + `functions/api/v1/room.js` + `public/js/room_view.js`）**：
  - 支持 6 位房间码与直达深链 `/?room=XXXXXX`（0 卡新好友自动租借公开展柜 5 张手牌 3 秒参战）；
  - 同步暗牌防窥提交：**Ban 对手 1 张 + 己方 4 卡优先级顺位（3 首发 + 1 替补防被 Ban！）+ 馆长暗招**，双方锁阵瞬间以 `fightV3` 结算 3 场并直接复用战报工作台一键复制 PNG 公开处刑。
- **📅 7 日策展人签到系统（`functions/api/v1/checkin.js` + `public/js/missions_view.js` + `public/js/crate_view.js`）**：
  - 累积 7 日循环签到（断签不清零，UTC 日幂等 409 防重），Day 3 送红木精选箱、Day 7 送 `2 红木箱 + 150 金粉`；库房快捷条与任务中心 7 列看板双入口，附游客自动存档安心提示。
- **🏆 全服排行榜 + 赛季段位与 6 枚徽章墙（`migrations/0011_leaderboard_indexes.sql` + `functions/api/v1/leaderboard.js` + `public/js/leaderboard_view.js`）**：
  - 支持 5 大实时 Top 30 榜单（盲斗战神 / 鉴宝狂人 / 万珍图鉴 / 极限连胜 / 传奇拉新）、月度赛季倒计时、5 档荣誉段位与 3×2 对称徽章墙。
- **📸 Discord 投放与晒图全面拉满（`public/og-home.png` + `public/index.html` + `public/js/share_studio.js`）**：
  - 升级首页 1200×630 真文物实拍 OG 卡片（241cm 罗马青铜像 VS 1.5cm 纸莎草圣甲虫，精简标题防 Discord 截断，`/og-home.png?v=2` 强刷缓存）；
  - 新增开箱欧气晒图 PNG 弹窗（`openPullFlexModal`）与盲斗/鉴宝全场景「📋 复制发 Discord (PNG)」一键写入剪贴板（自动印上个人 `/?ref=` 拉新短链）。
- **🖼️ R2 图床工具链升级（`scripts/sync_images_to_r2.py` + `scripts/switch_to_r2.py`）**：
  - 修复 Met 文件名含空格导致的 URL 编码失败问题；新增安全切换脚本严格按 `.r2_sync_done.txt` 切换图床，未上传项自动保留兜底 0 裂图。

---

## v1.0 – v1.1（2026-11-20 ~ 2026-11-21）：V1.0 完整全栈架构 + Oopbuy 联运 OAuth 2.0 + 竞技场 2.0 + 3D 撬箱与移动端适配

- **全量 24,081 张公有领域藏品双层架构**：Worker 紧凑列式索引（`functions/_data/catalog_compact.json`）+ 30 个 CDN 静态元数据分片（`public/data/meta_00~29.json`）+ 4KB 位图存档（`32,768-bit`）+ 12 位 Crockford Base32 恢复码 + GDPR 一键注销。
- **Oopbuy 深度增长与标准 OAuth 2.0 接入**：
  - 完整实现 OAuth 2.0 + PKCE (`S256`) + PC/H5 `prompt=none` 防循环静默免登 + App WebView JS Bridge（`oauthGetCode`/`oauthLogin`）+ `/auth/oopbuy/callback` 回调落地页 + `oopbuy_internal_uid` 双 ID 兼容；
  - 4KB 位图按位 OR 跨设备游客无损合并 + 首战资产锚定绑定引导（`+2 箱 + 100 金粉`）+ 配置驱动任务中心（逛商城 15s / 首单 HMAC-SHA256 Webhook / 每日 3 局 / 双条件拉新漏斗）+ 修复金粉兑换柜台（含周限购 Oopbuy `$5` 运费券）。
- **深度博弈竞技场 2.0 与交互体验**：
  - 两段式临场变阵（Act 1 盲禁先锋 → Act 2 变阵与 5 大 3 卡羁绊 + 4 枚馆长暗招）+ 街机冲撞动效与 Web Audio 合成音效 + 匹配雷达大厅 + 持久战斗历史档案（`0009_duel_history.sql`）+ 对局跨 Tab/刷新 `sessionStorage` 恢复 + 战术侦察提示；
  - 3D 博物馆货运木箱撬盖仪式（木屑粒子 + 稀有度箱缝神光柱 + 5 连 3D 盲盒翻牌）；
  - 移动端竖屏（`390×844`）全面适配（单行滑动导航、三栏并排手机战局、底部抽屉弹窗、防误触缩放）；
  - 受 `ADMIN_KEY` 保护的增长运营数据看板（`public/admin.html` + `GET /api/v1/admin-stats`）与 5 页签双语策展人规则手册（`public/js/rules_modal.js`）。
- **自动化质量保障**：`tests/v1_e2e.mjs` 覆盖 18 个完整全栈场景（含防重放、防作弊、乐观锁、OAuth PKCE、Webhook、签到、鉴宝、爬塔、6 位码约战房）。

---

## v0.7（2026-11-20）：Curio Clash 定名 + 175cm 比例尺/热敏小票双战报 + 毒舌红章分享秒解卡点（已迭代至 v1.2）

### 部署顺序
1. 数据库迁移（如尚未跑 0005 可一并执行；重复跑报 duplicate column 可忽略）：
   `npx wrangler d1 execute phase0_db --remote --file=./migrations/0005_phase0_bot_level.sql`
   `npx wrangler d1 execute phase0_db --remote --file=./migrations/0006_phase0_share_funnel.sql`
2. 部署：`npx wrangler pages deploy public --project-name curio-phase0-test --branch=main`
   - 未跑 0006 迁移也不会报错：`feedback.js` 会安全跳过漏斗计数。

### 改了什么
- **`clean_phase0.py` & `functions/_data/phase0_ready.json`**：新增 `clean_short_title()`，净洗 56 张可上场卡牌标题里的 `[...]` 与双语 `|` 符号（保留 `title` 原文用于词条关键词匹配），0 残余脏标题、不改变任何 v2 数值面板。
- **`public/index.html`**：
  - 英文正式定名为 **`Curio Clash`**（版本号 `v0.7`），导出文件名统一为 `curio-clash-*.png`；
  - 顶栏新增 `? Rules / ? 规则` 按钮；修复硬币局明确显示胜者；发牌后自动预加载手牌 WebP 图片；
  - 新增 **「战报梗图工作台（Meme Battle Report Studio）」**，带实时成图预览与双版式切换：
    - `🖼️ 16:9 横版比例尺战报 (1200×675)`：内置矢量绘制的 **175 cm 夜班保安真实物理比例尺对比栏**（按两件藏品外接矩形与真实厘米数等比缩放，极小物件自动带 `🔍` 放大镜指向），N 卡单杀名作自动触发 `SOLOED BY GIFT SHOP JUNK` 印章；
    - `🧾 博物馆事故赔偿小票 (660×1040)`：锯齿热敏纸风格，含 3 场完整比分、荒诞维修账单、合规 `objectID + creditLine` 与站点短链（0 第三方商标）；
  - 新增精准卡点前置验证：战报区支持实时预览 3 枚锁定态毒舌处刑红章（`SKILL ISSUE` / `GIFT SHOP JUNK` / `EMOTIONAL DAMAGE`），点击保存或分享 1 次即刻永久解锁全部红章并 0.1 秒去水印导出高清成图。
- **`functions/api/feedback.js`、`migrations/0006_phase0_share_funnel.sql`、`schema.sql`**：新增 `stamp_preview` / `receipt_view` 埋点（记录 `stamp_previewed`、`receipt_viewed`），未迁移库自动降级跳过。
- **`docs/curio_clash_game_design_v1.md`**：同步审核修订版商业化总案（月卡去随机箱、清除第三方商标、服务端生成 `og:image`、补齐六大「精准情绪卡点 × 拉新/付费双通道秒解锁」与带假设的收入测算模型）。

## v0.6（2026-11-19）：3 档人味 Bot + 4.5 秒开奖演出（未部署）

### 部署顺序
1. 数据库迁移（只跑一次；重复跑会报 duplicate column，可以忽略）：
   `npx wrangler d1 execute phase0_db --remote --file=./migrations/0005_phase0_bot_level.sql`
2. 部署：`npx wrangler pages deploy public --project-name curio-phase0-test --branch=main`
   - 顺序反了也不会出错：没跑迁移时只是少记 Bot 档位。
3. 确认线上是新版本：`curl -s https://curio-phase0-test.pages.dev/ | grep -c playReveal` 大于 0。

### 3 档 Bot（`functions/api/_bots.js`，新）
| 档位 | 什么时候出现 | 怎么打 | 模拟中玩家整局胜率（随手 / 照词条贪心） |
|---|---|---|---|
| 实习保安 | 前 2 局新手局；连输 2 局后兜底 | ban、选卡、站位全随机 | 50% / 57% |
| 值班策展人 | 其余情况（默认） | 按词条 ban、按词条排（即 v0.4 的 Bot） | 40% / 51% |
| 首席档案员 | 连赢 2 局后 | 估算每对卡在每个 Bout 的胜率（每对模拟 16 次），按期望胜场数选 ban 和阵容；预判玩家 50% 照词条排、50% 随手排，针对布阵 | 36% / 39% |

- 所有决定仍在发牌时做完、锁进 token，Bot 不看玩家的出战顺序。首席档案员会读玩家手牌的面板（“熟悉库房”的设定）。
- 首席档案员排兵平均约 3 ms CPU（本机 Node），在 Cloudflare 免费版 10 ms 的限制内。
- 连胜 / 连输按这名测试者在 `phase0_logs` 里最近 2 局的结果判断；数据库读不到时用值班策展人。
- 发牌页显示对手是哪一档和一句介绍；`deal` 返回 `bot`，token 里加 `bl`，`resolve` 返回 `bot_level` 并写进日志。
- `migrations/0005_phase0_bot_level.sql`（新）、`schema.sql`：`phase0_logs` 加 `bot_level`。`resolve.js` 写日志改成从字段最全的写法往下试（0005 → 0003 → 旧字段）。
- `tests/bots.mjs`（新）：两种玩家对 3 档 Bot 的胜率和排兵耗时；`tests/logs.mjs` 加 Bot 档位切换的逐局校验。

### 4.5 秒开奖演出（`public/index.html`）
- 0.8s 翻牌，稀有度徽章按档位发光 → 3 个 Bout 各 1.0s：抖屏，按逐回合记录掉血，伤害 / 暴击 / 闪避跳字，结束后显示胜负和词条生效对象 → 0.7s 比分盖章，弹出触发统计胶囊（同归于尽、钻缝修脚、命中词条、先手击倒、暴击）→ 显示分享和问卷。
- 右上角“跳过”和“⚡ 秒出结果”开关（记在 `localStorage.p0_instant`）；每个 Bout 下面有可展开的逐回合战报。
- 翻牌阶段等 CSS 动画真正播完再往下走（标签页在后台时动画会暂停），最多等 1.5s。

## v0.5（2026-11-18）：第 6 局小结页（已部署）

### 部署顺序
1. 数据库迁移（只跑一次；重复跑会报 duplicate column，可以忽略）：
   `npx wrangler d1 execute phase0_db --remote --file=./migrations/0004_phase0_summary.sql`
2. 部署：`npx wrangler pages deploy public --project-name curio-phase0-test --branch=main`
   - 顺序反了也不会出错：没跑迁移时只是不记录小结页的查看 / 分享。
3. 部署后确认线上是新版本：页面源码里能搜到 `showSummary`。

### 改了什么
- `public/index.html`：
  - 每局结算后把结果存进 `localStorage.p0_hist`（只存前 6 局）：胜负、比分、高光文案（中英）、同归于尽 / 钻缝修脚得手 / 命中词条次数、本局最大冷门、玩家打的趣味分。
  - 提交第 6 局的问卷后进入小结页（不再直接进加赛）：战绩、按胜率给的头衔（夜班保安 → 金牌策展人）、4 项统计、最大冷门（以小胜大，至少 2 倍才显示）、最好笑的一局（按玩家自己打的趣味分）、保存 / 分享小结图、继续加赛。
  - 小结图（960×810）：战绩、头衔、统计、最大冷门（没有时用最好笑那局）的两件藏品。
  - 提交第 6 局后刷新了页面、还没看过小结的，打开页面时先显示小结。
  - 修了一个竞态：上一页的分享图还在异步生成时切换页面，旧图会覆盖新图。现在给每次生成编号，只保留最新那次。
- `functions/api/feedback.js`：新增 `summary_view` / `summary_share` 两种记录，写在第 6 局那一行；没跑迁移时跳过。
- `migrations/0004_phase0_summary.sql`（新）、`schema.sql`：`phase0_logs` 加 `summary_viewed`、`summary_shared`。
- `docs/phase0_queries.sql`：加小结页查看 / 分享率的查询。
- `tests/logs.mjs`：加小结页记录的测试（迁移前后）。

### 注意
- 小结只统计这个浏览器本地存下的局。v0.5 上线前已经打过几局的测试者，小结里只有上线后打的那几局（标题会显示实际局数）；已经打完 6 局的老测试者看不到小结。

## v0.4.1（2026-11-18）：补对局日志（已部署）

### 部署顺序
1. 先跑数据库迁移（只跑一次；重复跑会报 duplicate column，可以忽略）：
   `npx wrangler d1 execute phase0_db --remote --file=./migrations/0003_phase0_v2_logs.sql`
2. 再部署：`npx wrangler pages deploy public --project-name curio-phase0-test --branch=main`
   - 顺序反了也不会出错：没跑迁移时 `resolve.js` 自动退回只写旧字段，只是这段时间的新字段和 Bout 明细会缺失。
3. 部署后打一局，确认有数据：
   `npx wrangler d1 execute phase0_db --remote --command "SELECT id, duel_idx, rules_ver, lang, mods, match_win FROM phase0_logs ORDER BY id DESC LIMIT 3"`
   `npx wrangler d1 execute phase0_db --remote --command "SELECT * FROM phase0_bouts ORDER BY id DESC LIMIT 3"`

### 改了什么
- `migrations/0003_phase0_v2_logs.sql`（新）、`schema.sql`：
  - `phase0_logs` 加字段：规则版本、界面语言、3 个词条、双方 5 张手牌、双方 ban 掉的卡、比分、玩家是否赢下整局、双方命中的增益词条数。
  - 新表 `phase0_bouts`，每个 Bout 一行：词条、双方出战卡、稀有度、体型、词条对谁生效、玩家可出战的 4 张里有几张符合词条（看玩家会不会按词条布阵）、胜负、结束方式、回合数、钻缝修脚、先手击倒次数、剩余 HP。
- `functions/api/resolve.js`：写入上面的字段；新字段写入失败时退回旧写法，Bout 明细写入失败只记日志，都不影响结算。
- `public/index.html`：结算请求带上当前界面语言。
- `docs/phase0_queries.sql`（新）：Phase 0.5 三个验证指标（6 局完赛率、趣味均分、分享点击率）、平衡性对照和词条 / 布阵分析的查询。
- `tests/logs.mjs`（新）：用 Node 自带 SQLite 测“没跑迁移”和“跑了迁移”两种库：
  `node --experimental-sqlite --no-warnings --import ./tests/register-json.mjs tests/logs.mjs`

### 注意
- v0.4 上线到 v0.4.1 之间的对局也是 v2 规则，但这些对局的新字段为空（`rules_ver = ''`），也没有 Bout 明细。查询里用 `rules_ver = 'v2'` 过滤。

## v0.4（2026-11-18）：移植总案 v2 规则（已部署）

### 部署前检查
1. 跑一致性测试和接口冒烟测试，都要通过：
   - `uv run --with numpy python3 docs/parity_check.py`：线上 JS 战斗 vs Python 模拟器
   - `node --import ./tests/register-json.mjs tests/smoke.mjs`：发牌 / 结算 / 反馈接口，300 局
2. 本地预览（没装 wrangler 也能用）：`node --import ./tests/register-json.mjs tests/dev-server.mjs 8788`，打开 http://localhost:8788
3. 部署命令不变：`npx wrangler pages deploy public --project-name curio-phase0-test --branch=main`
   - 部署瞬间正在打的那一局会提示 “expired — deal a new one”（旧 token 一律作废），点按钮重发即可。
   - 不需要数据库迁移。

### 改了什么
- `functions/_data/phase0_ready.json`：
  - 经 `clean_phase0.py` 剔除 2 张古埃及河马（941 → 939 张）。
  - 由 `docs/export_stats_v2.py` 写入 v2 面板：`hp` 110–180、`atk` 25–29、`crit`（百分数，1 位小数）、`size_cls`、`s_norm` / `a_norm`、`playable`。稀有度不加面板。
  - 134 张缺尺寸的卡标为 `playable: false`，不会再发到手里（可上场 805 张）。
- `functions/api/_battle.js`（新）：v2 战斗规则（厚重压制、稳准拍碎、钻缝修脚、抢先一步）、18 个展台词条、Bot 按词条 ban 和布阵。数值与 `docs/sim_curio.py`、`docs/sim_exhibits.py` 一致。
- `functions/api/_shared.js`：删掉旧的 `simOverkill1v1`；发牌只从可上场的卡里抽，每手 5 张。
- `functions/api/deal.js`：每手 5 张；第 3 局起公布 3 个展台词条，并返回每张手牌在各 Bout 的高亮（对手牌不高亮用到稀有度的词条）。Bot 的 ban、4 选 3 和站位在发牌时全部算好，写进 token（玩家 ban 掉 Bot 任意一张的 5 种情况各存一套阵容）。token 版本号 `v: 2`。
- `functions/api/resolve.js`：只接受 v2 token；按锁定的 Bot 阵容和每个 Bout 的词条结算；结果里带上词条和是否生效。
- `public/index.html`：版本号改为 v0.4；新手说明改成 v2 规则；词条横幅和手牌高亮；“4 张里选 3 张”；结算页显示词条生效对象、钻缝修脚、先手击倒；HP 条按加成后的上限算；尺寸档位改成 掌心 <15 cm / 中型 / 巨物 ≥60 cm。
- `tests/`（新，不会被部署）：`parity.mjs`、`smoke.mjs`、`dev-server.mjs` 和 JSON 导入用的 loader。

### 中文版（同属 v0.4）
- 页头加了 `中文 / EN` 切换按钮。默认按浏览器语言（`zh*` 用中文，其余英文），选择记在 `localStorage.p0_lang`。
- `public/index.html`：所有界面文字放进 `I18N` 字典（en / zh），包括新手说明、发牌页、结算页、问卷、分享图（印章、HP、免责声明、引流语）和接口报错。中文下部门名和“公元前”年份也会翻译；藏品标题和 creditLine 保持 Met 原文。分享图的断行改成中文按字断、英文按词断。
- `functions/api/_battle.js`：`publicMod` 同时返回 `name_zh` / `trigger_zh` / `effect_zh`。
- `functions/api/_shared.js`、`resolve.js`：新增中文高光文案 `generateFlavorCopyZh`，结算结果同时返回 `flavor_copy` 和 `flavor_copy_zh`，切换语言不用重新请求。
- 中文游戏名定为“奇珍对撞”（英文仍是工作名 `Museum Blind Duel`）。

### 刻意没改的
- 日志表不记录词条（`phase0_logs` 结构没变），需要分析词条时再加字段和迁移。
- 3 档人味 Bot：目前只有一档。有词条时按词条 ban 和布阵，新手局 70% ban 面板最强的卡、站位随机。
- 改前的线上代码备份在 `_backup_pre_v2/`。

---

## v0.3

### 部署顺序（不能乱，第 1 步必须先做）
1. 先配置线上密钥（现在代码不再有默认密钥，没配置时 /api/* 全部返回 500）：
   - 查看是否已配置：`npx wrangler pages secret list --project-name curio-phase0-test`
   - 没有就设置：`openssl rand -hex 32` 生成一串，然后 `npx wrangler pages secret put MATCH_SECRET --project-name curio-phase0-test`
2. 建一张表（可重复执行）：
   `npx wrangler d1 execute phase0_db --remote --file=./migrations/0002_phase0_resolved.sql`
3. 再部署（必须带 `--branch=main` 才能更新主地址）：
   `npx wrangler pages deploy public --project-name curio-phase0-test --branch=main`
   （部署瞬间正在打的那一局会提示“expired — deal a new one”，点按钮重发即可）

### 改了什么
- `functions/api/_shared.js`：去掉写在源码里的默认密钥；互相击倒的文案不再说赢家“survived”。
- `functions/api/deal.js`：token 里加一次性标记 `n` 和签发时间 `t`。
- `functions/api/resolve.js`：同一个 token 只能结算一次（重复提交返回 409）、2 小时过期；旧版 token 要求重发。
- `functions/api/feedback.js`：没配置密钥时报错。
- `public/index.html`：所有来自数据的文本都做 HTML 转义；接口出错时给出“重新发牌”按钮；分享图加了游戏名和链接、每张卡各自完整的 objectID + creditLine（最多 4 行）、胜者印章改为 LESS SHATTERED（互相击倒时）；拆分为 `Save PNG` 和 `Copy / Share` 两个独立按钮。
- `functions/_data/phase0_ready.json`：清掉标题里实体编码的标签（如 `&lt;i&gt;Tsuba&lt;/i&gt;`），并经 `clean_phase0.py` 剔除受限假图及敏感宗教/人体遗骸条目。
- `migrations/0002_phase0_resolved.sql`、`schema.sql`：新增 `phase0_resolved` 表。

### 刻意没改的
- 日志字段、退出问卷（下一步单独做）。
- r2.dev 公共地址（有限流，流量上来前换自定义域名）。
- 分享图里的 `Museum Blind Duel` 是工作名，定名后同步改 `index.html`。
