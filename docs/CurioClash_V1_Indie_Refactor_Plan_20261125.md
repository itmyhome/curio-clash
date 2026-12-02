# 《奇珍对撞 Curio Clash》V1.0 独立游戏化重构技术实施计划

> **生成日期**：2026-11-25  
> **依据文档**：《奇珍对撞 Curio Clash》独立卡牌游戏 V1.0 重构与海内外发行方案（Google Docs `1es-BACRAc7C-3lyeEqoJPmhSUs0VD-VIQf_h3jdgh4c`）  
> **适用仓库**：`/Users/xiet/project/phase0-web`（Cloudflare Pages + D1 SQLite + R2）  
> **全站业务日历**：UTC+8（日额度与每日特展每日 00:00 重置，周周期周一 00:00，月赛季 1 日 00:00）

---

## 一、总体架构策略与技术权衡

### 1. 核心架构选型：配置驱动的「双版本 Feature Flag 架构」
不直接物理删除现有的 Oopbuy 联动、游乐场 7 款街机、展柜盲斗（V1.1）、世界 Boss 与爬塔代码，而是在服务端新增统一特性开关模块 `functions/api/v1/_features.js`，通过环境变量 `CURIO_EDITION=indie_v1`（默认）与 `full` 一键切换版本形态，并随 `profile.features` 下发至前端。

- **优点**：零破坏性，保留现有 49/49 E2E 回归护城河；V1.1「展柜盲斗」重构完毕后可一键放开；若后续需恢复 Oopbuy 合作通道可零成本回切。
- **缺点与缓解**：前端如仍静态 `import` 隐藏页面模块，首屏仍会多拉取无用 JS。通过在 `public/js/app.js` 中对非 V1.0 视图改用动态 `import()` 懒加载，V1.0 模式下首屏完全不下载街机/盲斗/Oopbuy 脚本。

---

## 二、分阶段实施排期（V1.0 四期 + V1.1 预留）

### Phase 1：V1.0 架构瘦身、导航重构与核心规则解绑（预计 1.5–2 天）

1. **服务端特性开关与接口收口**
   - 新增 `functions/api/v1/_features.js`，默认 `CURIO_EDITION=indie_v1` 关闭 Oopbuy 联动、7 款街机、展柜盲斗/Boss/爬塔/杯赛及 7 日签到，开启双核心榜与每日特展；在 `functions/api/v1/_auth.js` 的 `buildClientProfile()` 注入 `features`。
2. **午夜鉴宝无限畅玩改造**
   - 修改 `functions/api/v1/blitz.js`、`_blitz_config.js` 与 `public/js/blitz_view.js`：取消每日 3 轮硬拦截，改为前 3 轮计入每日奖金池与冲榜成绩，第 4 轮起无缝进入无限自由鉴宝模式（仍保持 10 秒服务端防作弊校验、刷新最高连胜与战报分享）。
3. **排行榜收拢为 2 个核心榜 + 反鬼服逻辑**
   - 修改 `functions/api/v1/leaderboard.js` 与 `public/js/leaderboard_view.js`：新增「巡展单手最高分（`balatro_hand`）」与「鉴宝最高连胜（`blitz`）」双核心榜；当总参与人数 `< 100` 时只显示 Top 20 并隐藏总人数分母，消除冷启动鬼服感。
4. **顶部栏、导航与 EN-First 语言分流净化**
   - 修改 `public/index.html`、`public/js/app.js`、`public/js/i18n.js`：导航收拢为 4 个干净主入口（巡展 / 鉴宝 / 策展册 / 排行）；分散的音效开关收拢至顶部栏；彻底清除 `V1.5/V2.0/V3.x` 内部代号与 Oopbuy 导流入口；首次访问按 `navigator.language` 自动分流纯正英文版与中文版。

### Phase 2：「策展小丑牌 → 世界巡展」移动端 `100dvh` 一屏化重构（预计 2–3 天）

1. **去扑克化包装与 EN-First 地道术语重写**
   - 修改 `functions/api/v1/_balatro_config.js`、`public/js/balatro_view.js`、`public/js/i18n.js`：去除 `Balatro`、`Joker` 与「圣物就是小丑牌」文案；统一采用 `World Tour Run`、`Tour 1/6`、`Appraisal × Hype`（馆藏估价 × 策展热度）、`Curator's Relics`、`Wing Flush`、`Millennia Run`、`David & Goliath House`。
2. **`100dvh` 五段式单屏牌桌与 Dark Academia 视觉升级**
   - 修改 `public/js/balatro_view.js` 与 `public/css/app.css`：锁死牌桌视口 `100dvh`（顶部 HUD 12% + 5 槽圣物条 14% + 2×4 全 8 张手牌矩阵 50% + 实时牌型预览与排序条 10% + 底部大拇指坞 14%），零翻页决策；红蓝霓虹替换为复古暗金+羊皮纸铭牌质感，用内联 SVG 线性图标替代原生系统 Emoji。
3. **删除「智能挑最佳」，改为「关联牌柔和共振高亮」**
   - 删除 `smartPickBestHand()` 按钮，改为选中手牌时自动对同馆/跨纪元/巨微极差关联手牌施加温和暗金微光提示。
4. **0 卡直开 + 「每日特展 Daily Seed」**
   - 修改 `functions/api/v1/balatro.js`：支持 0 卡玩家直接使用公开展柜牌组开局；基于 UTC+8 `siteDay()` 生成确定性 PRNG 种子，全服同日挑战同一套牌库与商店序列。

### Phase 3：精选主题策展册、双语卡名清洗与 3:4 竖版战报引擎（预计 2 天）

1. **精选小型主题策展册（12–20 件/册）+ 二级全库档案**
   - 修改 `functions/api/v1/_catalog.js` 与 `public/js/codex_view.js`：首屏默认展示精选主题策展册，24,081 全量库收进二级「档案馆检索」Tab；移除 `0/40 UR 硬保底` 抽卡味进度条。
2. **离线双语卡名清洗管线**
   - 新增 `scripts/build_display_names.mjs`：正则清洗 2.4 万件英文原名冗余括号注释保证 2 行可读；精选 1,500–2,000 件高频文物离线生成 4–8 字幽默中文短名（`public/data/zh_curated_names.json`），保留英文原名作为副标题。
3. **去 Discord 化 3:4 竖版 Canvas 分享图 + 内置二维码**
   - 修改 `public/js/share_studio.js`：输出 `900×1200` 暗黑档案竖版战报（适配微信/小红书/Reddit/X），底部内置纯前端轻量 QR 码与自定义域名。

### Phase 4：基础设施加固、WebP CDN 预压缩与 Phase 1 漏斗埋点（预计 1.5–2 天）

1. **WebP 缩略图 R2/CDN 管线**
   - 新增 `scripts/build_webp_thumbs.mjs` 批量压缩核心池 `320px` WebP 缩略图托管至 R2；修改 `functions/api/img/[iid].js` 与 `public/js/api.js` 区分 `?v=thumb`（列表/手牌）与 `?v=full`（单卡鉴赏/战报生图）。
2. **首屏加载进度条、8–10 秒超时重试与全局异常监控**
   - 修改 `public/index.html` 与 `public/js/app.js`，注册 `window.onerror` / `unhandledrejection` 节流上报。
3. **Phase 1 种子验证 5 大漏斗埋点**
   - 新增 `migrations/0015_v1_funnel_events.sql` 与 `functions/api/v1/telemetry.js`，扩展 `functions/api/v1/admin-stats.js` 直接统计：首局进入率（>65%）、首局完赛率（>55%）、次局连开率（>40%）、战报/赠卡分享率（>8%）、次日留存 D1（>20%）。
4. **独立域名与 OG 卡片收口**
   - 绑定自定义域名（如 `playcurioclash.com` / `curioclash.gg`），更新 `public/index.html` 与社交 OG 绝对路径。

### Phase 5（V1.1 资料片预留边界）：「展柜盲斗」一屏竞技场与数值重整
- 延后至 V1.1 开启 `duel_enabled: true`：100dvh 上下 5+5 卡槽 + 中央 40% 主舞台、去除移动端 Hover、军师/建议 Ban 仅限第 1 局、ATK 拉宽至 `18–38`、场地词条放大至 `+20%–30%`、伤害/HP 整数化 + `OVERKILL` 标签、「博物馆事故报告」3:4 战报生图。

---

## 三、验证与验收标准
- `CURIO_EDITION=full` 下 `tests/v1_e2e.mjs` 维持 49/49 全通；
- `CURIO_EDITION=indie_v1` 下新增 Scenario 50–53（特性开关收口、鉴宝无限畅玩、每日特展确定性种子、5 大漏斗埋点聚合）；
- 390×844 手机竖屏 + 1280×800 桌面端实测：「世界巡展」8 张手牌零翻页同屏决策、纯正中/英分流无脏文案、3:4 战报图与二维码正常导出。
