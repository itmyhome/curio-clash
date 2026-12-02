# 《奇珍对撞（Curio Clash）》V3.1 经济止血、风控与财务对账修复报告

- **日期**：2026-11-23
- **依据报告**：[CurioClash_Economy_Audit_20261123.md](CurioClash_Economy_Audit_20261123.md)
- **验收状态**：全栈集成测试 **39 / 39 通过**（含 V3.1.1 复核 3 大边界漏洞 + V3.1.2 两处 P0 并发竞态与退款流水原子回滚专项验收）

---

## 一、核心修复清单（P0 + P1 全量三批落地）

### 第一批：P0 级经济止血与财务级对账
1. **重复卡单次结算（彻底杜绝二次返粉套利）**
   - 变更文件：`functions/api/v1/crate-open.js`、`functions/api/v1/workshop.js`、`functions/api/v1/social-claim.js`
   - 机制：开箱抽到重复卡后不再立即发放重复金粉，而是以 `{ iid, tier, refunded: false }` 进入重复暂存盘（仅在超过 20 条上限自动顶出时补发 1 次金粉）；在工坊 `salvage_card` 分解时优先消费 `refunded !== true` 的副本并结算 1 次，若全部已标记 `refunded: true` 则返回 `409 DUPLICATE_ALREADY_REFUNDED`。同时移除赠礼/换卡重复收卡时的 `+25` 凭空印粉逻辑，改为保留副卡与馆藏溯源印章。
2. **已获普通箱跨天保全（每日配额 + 永久奖励箱双账本）**
   - 变更文件：`functions/api/v1/_economy.js`、`functions/api/v1/_auth.js`、`functions/api/v1/crate-open.js`、`functions/api/v1/checkin.js`、`functions/api/v1/_oopbuy.js`、`functions/api/v1/oopbuy-auth.js`、`functions/api/v1/dust-exchange.js`、`functions/api/v1/museum.js`、`functions/api/v1/boss.js`、`functions/api/v1/cup.js`、`functions/api/v1/duel-resolve.js`、`functions/api/v1/blitz.js`、`functions/api/v1/arcade.js`、`functions/api/v1/peggle.js`、`public/js/crate_view.js`
   - 机制：将普通木箱拆分为受每日上限约束的 `crates_free`（日配额，普通上限 6 / 月卡上限 18）与永不跨天清零的 `entitlements.bonus_crates`（永久奖励/购入库存，上限 60）。所有签到、任务、拉新、绑号、金粉换箱、小游戏与分馆里程碑赠送的普通箱统一调用 `grantBonusCrates()`；开箱时 `consumeOrdinaryCrate()` 优先消耗日配额再消耗永久库存；跨 UTC 00:00 刷新时自动把旧存档超过日上限的 `crates_free` 无损迁入 `bonus_crates`；接口仍保持 `crates_free = crates_daily + crates_bonus` 向下兼容，并在撬箱大厅标注永久库存数。
3. **游客合并防小号叠刷初始箱/金粉**
   - 变更文件：`functions/api/v1/_oopbuy.js`、`functions/api/v1/_auth.js`
   - 机制：`mergeGuestIntoCloudUser()` 新增 `entitlements.guest_asset_merges` 计数，每个 Oopbuy 云账号最多只允许合并 **1 次**游客流动资产（金粉、普通箱转入 `bonus_crates`、红木箱）；后续再合并其它游客档时仅无损合并图鉴位图、硬壳、印章与最高纪录，不再叠加初始 4 箱与 60 金粉。
4. **真券财务级对账单与统一经济流水台账**
   - 变更文件：`migrations/0014_economy_ledger_and_redemptions.sql`、`functions/api/v1/_economy.js`、`functions/api/v1/dust-exchange.js`、`functions/api/v1/admin-stats.js`、`tests/dev-server.mjs`
   - 机制：
     - 新增 `coupon_redemptions` 表，发券遵循 `PENDING -> ISSUED`（失败乐观锁冲突时回滚券池并置为 `ROLLED_BACK`），支持 `idempotency_key`（请求体或 `Idempotency-Key` 头）防重放。
     - 新增 `economy_ledger` 统一经济流水台账，记录开箱、分解、绑号、任务、拉新、签到、对战、游乐场、分馆、策展与兑券等所有核心资产变动。
     - 运营看板 `/api/v1/admin-stats` 新增 `redemptions_summary` 与 `ledger_summary` 财务对账聚合字段。

### 第二批：P0/P1 街机反作弊与共享活动金粉封顶
5. **街机与弹珠台服务端结果可信度校验**
   - 变更文件：`functions/api/v1/_economy.js`、`functions/api/v1/arcade.js`、`functions/api/v1/peggle.js`、`public/js/suika_game.js`、`public/js/tower_game.js`、`public/js/survivors_game.js`、`public/js/peggle_view.js`
   - 机制：`validateArcadeResultProof()` 校验 4 款街机（合成大西瓜、古董叠叠高、午夜割草、物理弹珠台）的分数与阶数/层数/存活时长/消除橙钉数合理边界，以及 `telemetry.elapsed_ms`（并支持通过环境变量 `STRICT_ARCADE_TIMING=1` 开启生产严格计时），异常伪造报文统一拦截返回 `422 INVALID_GAME_PROOF`。
6. **跨模式共享每日活动金粉总预算 + 鉴宝狂飙日上限**
   - 变更文件：`functions/api/v1/_economy.js`、`functions/api/v1/duel-resolve.js`、`functions/api/v1/room.js`、`functions/api/v1/cup.js`、`functions/api/v1/boss.js`、`functions/api/v1/blitz.js`、`functions/api/v1/gauntlet.js`、`functions/api/v1/balatro.js`、`functions/api/v1/arcade.js`、`functions/api/v1/peggle.js`
   - 机制：引入 `SHARED_ACTIVITY_DUST_CAP = 260` 每日共享活动金粉总预算，同时为午夜鉴宝狂飙增设 `BLITZ_DAILY_DUST_CAP = 200` 日上限，彻底解决多模式叠刷导致的每日 1,330+ 金粉通胀问题，普通玩家只玩 1~2 个喜欢的模式即可拿满日常收益。

### 第三批：P1 首周策展平滑化与计榜竞技公平化
7. **首周策展册奖励梯度平滑化**
   - 变更文件：`functions/api/v1/exhibits-claim.js`
   - 机制：前 3 本策展册保持 `+1 高闪红木箱 + 100 金粉`（保留强新手首日正反馈）；第 4 本起改为每满 3 本（`#6/#9/#12/#15/#18`）发放 `+1 高闪红木箱 + 80 金粉`，中间策展册发放 `+1 永久奖励木箱 + 60 金粉`，将首周红木箱峰值从 18 个平滑至合理曲线。
8. **计榜竞技公平 1★ 统一规则声明**
   - 变更文件：`functions/api/v1/cup.js`、`functions/api/v1/room.js`
   - 机制：确认主题杯赛与好友约战房均采用无工坊星级/配件碾压的标准 1★ 公平战斗模型，并在响应中显式透出 `fair_play_standardized: true`。

---

## 二、V3.1.1 独立复核 3 大边界问题闭环（2026-11-23 追加）

1. **P0 真券发放与订单状态 100% 原子一致（根除 `PENDING` 悬空）**
   - 变更文件：`functions/api/v1/_auth.js`（新增 `buildSaveUserOptimisticStmt`）、`functions/api/v1/dust-exchange.js`、`tests/dev-server.mjs`（`batch()` 升级为真实 `BEGIN IMMEDIATE ... COMMIT / ROLLBACK` 事务）。
   - 修复：将「乐观锁扣粉入包（`UPDATE users`）」与「兑换单置为 `ISSUED`（`UPDATE coupon_redemptions ... AND EXISTS(SELECT 1 FROM users WHERE id=? AND version=?)`）」合并进**同一笔 D1 `env.DB.batch()` 原子事务**；任何写库失败均整体回滚，自动释放券池并记录 `ROLLED_BACK`，绝不返回 200 假成功或留下悬空 `PENDING`。
2. **P1 奖励箱 60 满仓前置拦截 + 流水严格记真实增量**
   - 变更文件：`functions/api/v1/dust-exchange.js` 及全部 11 处 `grantBonusCrates()` 调用点。
   - 修复：兑换 `free_crate` 前校验 `getBonusCrates(user) >= MAX_BONUS_CRATES (60)`，满仓直接返回 `409 BONUS_CRATES_FULL`（零扣款、零假流水）；全站所有永久木箱台账统一以 `grantBonusCrates()` 实际返回增量入账。
3. **P1 历史 V3.0 无 `refunded` 标记副本严格禁二次返粉**
   - 变更文件：`functions/api/v1/workshop.js`、`functions/api/v1/crate-open.js`、`functions/api/v1/social-create.js`、`functions/api/v1/social-claim.js`。
   - 修复：改为显式白名单 `refunded === false`；凡 V3.0 历史旧副本（`refunded === undefined`）或社交换入副本（`refunded === true`）在分解、溢流及挂单撤回时均严禁二次返粉。
4. **主站真券核销与退款对账 Webhook 闭环**
   - 变更文件：`functions/api/v1/webhook/oopbuy.js`、`functions/api/v1/admin-stats.js`。
   - 修复：新增 `coupon.redeemed`（`ISSUED -> REDEEMED`）与 `coupon.refunded`（`ISSUED/REDEEMED -> REFUNDED`，支持 `restore_dust: true` 原子退粉并写 `economy_ledger`），并在 `/api/v1/admin-stats` 汇总 `redeemed` / `refunded` / `rolled_back`。

---

## 三、V3.1.2 两处 P0 并发竞态与流水原子性闭环（2026-11-23 二次复核）

1. **P0 发券并发竞态（避免返回 409 但订单被标为 `ISSUED`）**
   - 变更文件：`functions/api/v1/dust-exchange.js`
   - 机制：将 `UPDATE users`、`UPDATE coupon_redemptions`、`INSERT economy_ledger` 纳入同一 `env.DB.batch()` 事务；`orderIssuedStmt` 不再只查 `version = nextVer`，而是在 SQL 事务内强校验 `EXISTS (SELECT 1 FROM users WHERE id = ? AND version = ? AND instr(entitlements_json, ?) > 0)`（匹配本笔唯一 `redemptionOrderId`），不满足则向 `NOT NULL` 字段 `status` 写 `NULL`，在 SQLite 事务内直接强制 `ROLLBACK` 整批写入（随后释放券池并标记 `ROLLED_BACK`，返回 `409 EXCHANGE_CONFLICT_RETRYABLE`）。
2. **P0 退款并发竞态（避免订单已 `REFUNDED` 且事件已去重，却丢失 300 退粉）**
   - 变更文件：`functions/api/v1/webhook/oopbuy.js`
   - 机制：退粉改用 SQL 原子相对增量 `UPDATE users SET dust = MAX(0, dust) + ?, version = version + 1 WHERE id = ?`，彻底消除与玩家并发开箱/对战的版本号冲突；同时通过 `noteStamp`（含唯一 `event_id`）在 `insertEventStmt` 内以 `NOT NULL` 强校验 `coupon_redemptions` 确实完成状态流转。
3. **P1 退款流水写入失败不再返回假成功**
   - 变更文件：`functions/api/v1/webhook/oopbuy.js`
   - 机制：将 `INSERT INTO economy_ledger (user_id, ...)` 直接合并进同一 `env.DB.batch()`（并用 `(SELECT id FROM users WHERE id = ?)` 校验用户存在），流水写库失败会回滚整笔退款单与事件去重表并返回 `500 COUPON_RECONCILE_FAILED`，保证主站以同一 `event_id` 重投时完整退粉成功。

---

## 四、测试与上线清单

- **本地全栈验收命令**：
  ```bash
  node --experimental-sqlite --no-warnings --import ./tests/register-json.mjs tests/v1_e2e.mjs
  ```
  结果：**39 / 39 全部通过**（含场景 39 并发竞态与退款流水失败整批回滚专项验收）。
- **上线前远程 D1 迁移（必执行）**：
  ```bash
  npx wrangler d1 migrations apply phase0_db --remote
  ```
- **可选生产严格街机计时开关**：在 Cloudflare Pages 环境变量中设置 `STRICT_ARCADE_TIMING=1`。
- **生产部署命令**：
  ```bash
  npx wrangler pages deploy public --project-name curio-phase0-test
  ```
