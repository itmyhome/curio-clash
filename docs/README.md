# 《奇珍对撞（Curio Clash）》文档总索引与后续路线图

> **更新日期**：2026-11-23（UTC+8）  
> **当前基线**：本地候选版本全栈验收 **44 / 44 通过**（Phase 1 上线前代码收口 1.1–1.4 已全部完成：注销一致性、纯玩法/真券停发开关、真券回调跨号 403 归属与 `restore_dust` 严校验、券包实时状态、策展梯度文案、发布文档更新）；生产库当前停在 `0013`，最新版代码尚未部署。  
> **总原则**：先完成 **「纯玩法对外上线」**（不依赖主站排期），再独立完成 **「Oopbuy 联运与真券小流量试点」**，最后基于线上真实数据推进中期留存与商业化。

---

## 一、`docs/` 文档分类总索引（先看“当前生效”，历史复核仅作留痕）

### 1. 当前生效基准（日常研发 / 测试 / 运营 / 发布必读）

| 文档 | 定位 | 适用角色 | 当前状态 |
|---|---|---|---|
| [CurioClash_Release_Readiness_20261123.md](CurioClash_Release_Readiness_20261123.md) | **正式上线核对总清单**（生产 0013 → 0014 升级、纯玩法上线门禁、Oopbuy 联运单独门禁） | 全员 / 发布负责人 | **最高优先（发布总控）** |
| [CurioClash_GoldDust_Operations_Plan_20261123.md](CurioClash_GoldDust_Operations_Plan_20261123.md) | **金粉获取、消耗与运营方案**（UTC+8 日历、260 共享玩法上限、三阶段运营推法、客服与对账口径） | 运营 / 客服 / 测试 | **当前生效口径** |
| [CurioClash_V312_Oopbuy_Staging_Test_20261123.md](CurioClash_V312_Oopbuy_Staging_Test_20261123.md) | **Oopbuy 真券预发联调手册**（独立预发配置、Webhook 签名契约、5 步双端逐单验收） | 主站研发 / 游戏研发 / 测试 | **联调执行契约** |
| [CurioClash_Card_Rarity_Balance_20261123.md](CurioClash_Card_Rarity_Balance_20261123.md) | **稀有度与战力方案**（SSR/UR 对同体型攻 +1 实装规则与 24,000 场/档模拟验证） | 策划 / 游戏研发 / 测试 | **已实装（41/41 通过）** |
| [curio_clash_game_design_v1.md](curio_clash_game_design_v1.md) | **游戏策划总案（Master GDD）**（核心循环、展柜分档、战斗框架与长期愿景；经济细节以上述运营方案为准） | 策划 / 新成员入项 | **核心设计总纲** |
| [exhibit_modifiers_v1.md](exhibit_modifiers_v1.md) | **18 条展台词条数值校准表**（反差类 80% + 部门彩蛋 20%，单场 +15pp 校准） | 策划 / 数值 / 测试 | **当前生效数值** |

### 2. 历史审计、修复与复核档案（留痕可查，无需作为最新开发口径）

| 文档 | 阶段与作用 | 闭环状态 |
|---|---|---|
| [CurioClash_业务逻辑与代码审查_20261122.md](CurioClash_业务逻辑与代码审查_20261122.md) | v1.5.1 代码审查（CC-01~CC-09：开关拦截、合并/换卡/回调回滚等） | 已闭环并纳入 E2E 场景 24 |
| [CurioClash_Economy_Audit_20261123.md](CurioClash_Economy_Audit_20261123.md) | V3.0 经济系统全面审计基线与问题定级 | 已转入 V3.1–V3.1.2 修复 |
| [CurioClash_V31_Economy_Remediation_20261123.md](CurioClash_V31_Economy_Remediation_20261123.md) | V3.1 / V3.1.1 / V3.1.2 经济止血、双账本、反作弊与事务并发修复记录 | 已完成，39/39 → 41/41 通过 |
| [CurioClash_V31_Economy_Verification_20261123.md](CurioClash_V31_Economy_Verification_20261123.md) | V3.1 首轮复核（定位 `PENDING`、60 满仓扣粉、历史副本 3 项漏洞） | 3 项已修复闭环 |
| [CurioClash_V311_Economy_Verification_20261123.md](CurioClash_V311_Economy_Verification_20261123.md) | V3.1.1 二轮复核（定位发券/退款并发竞态与退款流水失败） | 3 项已在 V3.1.2 修复闭环 |
| [ghost_pvp_proposal_v1.md](ghost_pvp_proposal_v1.md) | 早期异步幽灵对战草案（v0.6 阶段） | 已演进落地为 `/r/` 踢馆与好友约战房 |

### 3. 数值模拟与离线查询脚本（研发辅助工具）

- 数值模拟：`sim_curio.py`（核心战斗胜率与克制环）、`sim_exhibits.py`（18 词条单场校准）、`sim_coverage.py`（词条卡池命中率）、`export_stats_v2.py`、`parity_check.py`。
- 离线分析 SQL：`phase0_queries.sql`（早期 Phase 0 对局统计查询）。

---

## 二、统一核心口径（消除跨文档演进差异）

1. **全站业务日历**：统一采用 **UTC+8**（北京时间 / 新加坡时间）。每日 00:00 重置配额与日常任务，周一 00:00 重置周限额，每月 1 日 00:00 为月赛季起止，运营看板按同一时区归日。
2. **经济安全基线**：
   - 普通箱拆分为日配额 `crates_free`（6 / 月卡 18）+ 永久奖励箱 `bonus_crates`（上限 60，满仓购箱返回 `409 BONUS_CRATES_FULL` 绝不空扣）。
   - 日常玩法金粉全站共享 **260 / 日** 上限（鉴宝狂飙单独 200 / 日）。
   - 重复卡严格采用显式白名单 `refunded === false` 单次结算（V3.0 历史旧副本与社交换入副本均不可二次返粉）。
   - 真券发券与核销/退款均走单事务 D1 `batch()` + 事务内 `NOT NULL` 强校验与 `economy_ledger` 流水同提交。
3. **战力与稀有度**：基础面板由物理尺寸、馆内资历与年代决定；**SSR / UR 对同体型目标攻击 +1**（1★ 起生效，开箱/图鉴/预览/战报全链路透出）；主题杯与好友约战房维持标准 1★ 统一规则。
4. **线上与本地差异提醒**：生产 D1 目前仅迁移至 `0013` 且新版代码未发布；线上切 UTC+8 与升级 `0014` 必须严格按下方 Phase 2 窗口执行。

---

## 三、接下来的四阶段执行路线图

```mermaid
flowchart LR
    P1["Phase 1: 上线前代码收口\n(0.5~1天 · 游戏端独立)"] --> P2["Phase 2: 纯玩法预发与正式发布\n(1~2天 · 游戏端+运维+测试)"]
    P2 --> P3["Phase 3: Oopbuy 联运与真券小流量\n(依赖主站研发排期)"]
    P3 --> P4["Phase 4: 中期留存与商业化演进\n(上线后 2~6 周 · 数据驱动)"]
```

### Phase 1：上线前代码收口（P0 · ✅ 已完成，44 / 44 全栈验收通过）

已完成所有不依赖主站的上线前代码与文档收口：

| 序号 | 任务 | 改动范围 | 状态与验收 |
|---|---|---|---|
| 1.1 | **账号注销前后端一致性修复** | `public/js/shop_view.js`、`functions/api/v1/account-delete.js` | ✅ 已完成（场景 42）：写库失败返回 `500 ACCOUNT_DELETE_FAILED` 且不清 Cookie/恢复码；成功后删主档、清活跃任务、取消未成交社交挂单并如实告知审计留存口径。 |
| 1.2 | **纯玩法开关与独立真券停发开关** | `functions/api/v1/dust-exchange.js`、`functions/api/v1/_auth.js`、`functions/api/v1/missions.js`、`public/js/dust_modal.js`、`public/js/app.js`、`public/js/missions_view.js`、`public/js/crate_view.js` | ✅ 已完成（场景 43）：`OOPBUY_INTEGRATION_ENABLED=0` 隐藏主站绑定/任务/真券入口；`COUPON_REDEMPTION_ENABLED=0` 硬停新发真券（返回 `503`），同时**已发真券的核销/退款回调继续正常处理**。 |
| 1.3 | **真券回调归属校验、布尔强校验与券包实时状态** | `functions/api/v1/webhook/oopbuy.js`、`functions/api/v1/_auth.js`、`public/js/dust_modal.js` | ✅ 已完成（场景 44）：跨账号回调返回 `403 COUPON_OWNER_MISMATCH`（零改动）；`restore_dust` 非布尔返回 `400 INVALID_RESTORE_DUST_TYPE`；玩家券包实时同步 `ISSUED / REDEEMED / REFUNDED`；前端兑换传稳定 `idempotency_key`。 |
| 1.4 | **旧文案修正与发布文档对齐** | `public/js/codex_view.js`、`public/js/dust_modal.js`、`README.md`、`wrangler.toml` | ✅ 已完成：策展册按钮与提示同步 V3.1 梯度奖励；金粉弹窗更新当前准确口径；`README.md` 区分“生产 0013 → 仅增量执行 0014”与“空库初始化”；`wrangler.toml` 标注 Preview/Prod 绑定隔离提醒。 |

---

### Phase 2：纯玩法预发验收与正式对外上线（P0 · 约 1–2 天，游戏端 + 运维 + 测试）

> 目标：在主站联运排期独立推进的同时，先让高质量的「纯玩法版本（24,081 文物开箱 + 盲斗 + 4 合 1 游乐场 + 策展/分馆 + 排行分享）」安全对外上线。

1. **环境与数据库核对（运维 + 游戏端）**
   - 核对 Cloudflare Pages Preview / Production 各自绑定的 D1 ID，确保预发与生产完全隔离。
   - 核对生产环境变量：关闭 `ALLOW_TEST_MOCKS`、`PAID_SHOP_ENABLED`，确认 `MATCH_SECRET`、`ADMIN_KEY`、`COUPON_REDEMPTION_ENABLED=0`（纯玩法阶段），可选开启 `STRICT_ARCADE_TIMING=1`。
   - 留存当前生产 Pages 部署版本 ID 与 D1 Time Travel 恢复点。
2. **预发真机全链路验收（测试 + 游戏端）**
   - 在独立预发库完成 `0013 → 0014` 增量迁移与重复执行验证。
   - 桌面 Chrome、iOS Safari、Android 实机跑通：建档、开箱、展柜、SSR/UR 同体型 +1 盲斗、游乐场 4 款游戏与断点续玩、金粉换游戏道具、R2 与 14 张 Met 原图兜底、战报 PNG、退出/恢复码找回、注销。
3. **正式发布与首个日切值守（运维 + 游戏端）**
   - 选择 **UTC+8 08:00–23:59** 窗口执行生产 `0014` 迁移并发布同一候选版本（确保首次切换 UTC+8 时与旧 UTC 日键一致）。
   - 监控建档、开箱、结算、兑换接口错误率与延迟，并盯守首个 **UTC+8 00:00** 日切刷新。
   - 遇重大故障优先执行 Pages 代码回滚，再独立核对 D1 账务数据。

---

### Phase 3：Oopbuy 账号打通、主站任务与真券小流量试点（P0 · 依赖主站研发排期）

> 目标：验证“游戏活跃 → 绑定注册 → 领券核销 → 增量首单/国际发货”的真实商业转化与财务对账闭环。

1. **主站侧联调准备（主站研发）**
   - 确认预发 / 生产 OAuth 回调地址、PC / H5 / App WebView 登录态及 OpenID / `internal_uid` 映射。
   - 落地并验证 4 类主站可靠回调发送器与失败退避重试：`order.paid`、`parcel.shipped`、`coupon.redeemed`、`coupon.refunded`。
2. **双端隔离预发逐单对账（主站 + 游戏端 + 测试）**
   - 按 [CurioClash_V312_Oopbuy_Staging_Test_20261123.md](CurioClash_V312_Oopbuy_Staging_Test_20261123.md) 完整跑通 5 步验收（$1 与 $5 各走一次兑换 → 核销 → 退款 → 同 `event_id` 重投去重 → 跨账号归属拒收 → 失败重试恢复），留存两侧单号、事件号、券单状态、流水与余额对账证据。
3. **小流量限量试点（运营 + 业务）**
   - 打开 `COUPON_REDEMPTION_ENABLED=1`，首批在 `/admin.html` 小批量导入测试预算券码（如先放 20 张 `$1` 券验证新客首次核销；跑顺后对有待发国际包裹用户放 5 张 `$5` 运费券）。
   - 用同批次对照组核算 **核销率、退款率、增量有效首单、增量国际发货、扣券后贡献毛利**，数据达标再扩量。

---

### Phase 4：中期留存、经济调优与长期消耗（P1/P2 · 上线后 2–6 周，数据驱动）

1. **首周收藏节奏与长期金粉深坑**
   - 观察线上真实数据：若玩家首日仍过快扫完约 17 本策展册，可补充“策展册每日领奖上限（如 3 本/日）”或新增高阶策展册（8/10 张门槛）；同步补充 **限量定向馆藏兑换** 与 **展厅/外观长期消耗池**。
2. **真券精细化风控与资格升级**
   - 依据试点结论决定是否在服务端补齐“$1 限新客首次一次”、“$5 绑定待发包裹/履约信号”、“全局活动批次预算上限”及“退款是否补回当周额度”。
3. **竞技规则与反作弊深化**
   - 商业化月卡正式开放前明确全服连胜榜是否排除连胜护盾（或拆分公平榜/常规榜）。
   - 若线上出现街机脚本刷分，再升级更细粒度的服务端回放摘要或隔离可兑真券的活动金粉池。

---

## 四、建议立即启动的下一步

**Phase 1 已全部收口通过（44/44）。** 下一步可直接进入 **Phase 2（纯玩法预发验收与正式发布）**：核对 Cloudflare Preview/Production 的 D1 绑定与环境变量（建议纯玩法阶段设置 `OOPBUY_INTEGRATION_ENABLED=0`、`COUPON_REDEMPTION_ENABLED=0`、`ALLOW_TEST_MOCKS=0`、`PAID_SHOP_ENABLED=0`、`STRICT_ARCADE_TIMING=1`），在 **UTC+8 08:00–23:59** 窗口仅增量执行 `0014` 迁移并发布候选版本。
