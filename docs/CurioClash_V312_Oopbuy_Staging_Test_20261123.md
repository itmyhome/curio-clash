# 奇珍对撞 V3.1.2 复核与 Oopbuy 真券预发联调

2026-11-23

## 本地复核结果

**上轮两处并发问题已通过复测。** 项目全栈测试 39/39 通过。另在独立 SQLite 环境启用 HMAC 验签，重复验证了余额、券单、券池、流水和事件去重状态。

| 场景 | 实测 |
| --- | --- |
| 发券与玩家入账并发 | 返回 409，订单进入 ROLLED_BACK，券池恢复。玩家保留正常玩法增加的 15 金粉，余额为 1,015，券包无券，扣粉流水 0 条。同一兑换请求重试后正常扣 300 金粉并发券。 |
| 退款与玩家入账并发 | 余额 **715 + 25 + 300 = 1,040**，券单为 REFUNDED。同一退款事件再次投递返回 duplicate，余额仍为 1,040，退款流水仍为 1 条。 |
| 退款流水写入失败 | 返回 500，券单保持 REDEEMED，余额保持 715，事件去重记录和退款流水均为 0 条。移除故障后用同一事件号重投，退款成功。 |

代码和测试见 [发券事务](../functions/api/v1/dust-exchange.js#L331) · [核销与退款事务](../functions/api/v1/webhook/oopbuy.js#L114) · [专项测试 39](../tests/v1_e2e.mjs#L2193)。

## 1. 准备独立环境

| 负责人 | 准备项 |
| --- | --- |
| 游戏端 | 部署 V3.1.2 到可供主站预发服务访问的固定 HTTPS 地址。用独立 Pages 预发项目或现有项目的 Preview 环境，确认该环境的 DB 绑定指向独立预发 D1。核对数据库名称和 ID 后再执行迁移。现有 wrangler.toml 没有单列预发数据库，不能凭项目名里的 test 判断数据库隔离。 |
| 游戏端 | 如果是空库，可按本地测试已验证的表结构顺序建立 schema.sql 和 0007–0014。已有库按实际迁移历史只执行缺失迁移。确认 users、coupon_pool、coupon_redemptions、economy_ledger、oopbuy_webhook_events 可用。用预发 OAuth 配置登录和绑定，在主站预发 OAuth 注册的回调地址应与 OOPBUY_REDIRECT_URI 一致。配置独立预发 OOPBUY_WEBHOOK_SECRET、ADMIN_KEY，关闭 ALLOW_TEST_MOCKS。 |
| 主站研发 | 准备两个已绑定的预发账号，真实可用的预发测试券码和可核销、退款的测试订单或运单。确认主站身份标识与游戏 OAuth 绑定一致，优先使用同一预发 OAuth 客户端返回的 OpenID。给出核销和退款事件发送点、投递日志与重试操作入口。 |
| 测试或运营 | 在游戏预发 /admin.html 导入对应测试券码。两档券池分别为 oopbuy_coupon_1 和 oopbuy_coupon_5。首轮用账号 A 和一张 $1 券跑通链路。再用账号 B 或同一账号另一 SKU 验证 $5 运费场景。两个账号都记录初始余额及预发活动奖励。 |

部署参考 [当前 Wrangler 配置](../wrangler.toml) · [已验证的本地建库顺序](../tests/dev-server.mjs#L71) · [Pages 绑定](https://developers.cloudflare.com/pages/functions/wrangler-configuration/#bindings) · [D1 迁移](https://developers.cloudflare.com/d1/reference/migrations/)。

## 2. 对齐主站回调契约

目标地址为游戏预发域名下的 **POST /api/v1/webhook/oopbuy**。主站核销成功、取消或退款最终成功后，分别提交 coupon.redeemed 和 coupon.refunded。业务状态提交后由可靠投递任务发送事件。记录事件、业务单号、每次发送状态和最近响应。预发至少确认正式发送器可在失败后重新投递。

| 字段 | 约定 |
| --- | --- |
| event_id | 字符串，最多 80 字符，全局唯一。一次真实业务事件只生成一个 ID，重试保持不变。核销与退款使用不同事件号。 |
| event_type | coupon.redeemed 或 coupon.refunded。 |
| oopbuy_uid | 当前核销账号的预发 OpenID，或双方已验证可与此绑定匹配的主站内部用户 ID。 |
| coupon_code | 主站实际核销或退款关联的原券码，保持大小写一致。 |
| order_id | 主站核销或退款关联的业务单号。游戏返回的 order_id 是另一套编号，通常以 CRD- 开头。对账同时记录两者。 |
| restore_dust | 退款通知中明确传 JSON 布尔值。只有业务确认应返金粉时传 true，金额由游戏按原兑换单计算。部分退款和重复使用政策先由两边确认。 |

每次发送用秒级 Unix 时间戳。X-Oopbuy-Timestamp 为时间戳，X-Oopbuy-Signature 为预发共享密钥对“时间戳 + 点 + 原始请求体”的 HMAC-SHA256 十六进制摘要，验签时间窗口 5 分钟。重试更新发送时间并重新签名，保留同一事件号和业务数据。密钥由两端环境配置管理。

| 游戏端结果 | 主站处理 |
| --- | --- |
| 200，返回预期 status，或返回同一已确认事件的 duplicate: true | 标记已送达，保存响应和业务单号。 |
| 409 COUPON_RECONCILE_CONFLICT、500 COUPON_RECONCILE_FAILED 或超时 | 以同一事件号退避重试，并更新签名。耗尽后告警和留待补投。 |
| 200，ignored 为 USER_NOT_LINKED 或 COUPON_ORDER_NOT_FOUND | 留待对账并告警。核对环境、身份和券码后再处理。 |
| 200，ignored 为 ORDER_STATUS_UNCHANGED | 对照 current_status 与业务记录，确认是重复通知、退款后的迟到核销，或需人工处理的不一致。 |
| 400、401 | 记录失败并查字段、原始请求体、密钥与时间。配置确认后重投。 |

接收端见 [账号与签名校验](../functions/api/v1/webhook/oopbuy.js#L30) · [回调签名定义](../functions/api/v1/_oopbuy.js#L170) · [核销及退款状态](../functions/api/v1/webhook/oopbuy.js#L72)。

## 3. 用主站真实预发流程验收

| 顺序 | 操作 | 通过条件 |
| --- | --- | --- |
| 1 | 用绑定账号在游戏兑换 $1 测试券 | 券单 ISSUED，券包入券，库存减少 1，扣粉流水 1 条且 delta = -300。记录游戏兑换单号。 |
| 2 | 同一主站账号在适用的预发订单中使用该券，完成实际核销 | 主站订单显示券已使用。主站发送 coupon.redeemed，游戏同一券单 REDEEMED。记录主站单号及核销事件 ID，游戏余额无额外兑换扣款。 |
| 3 | 对该预发订单走实际取消或全额退款，且本用例约定恢复金粉 | 主站发送 coupon.refunded，游戏券单 REFUNDED，返 +300 一次，产生唯一退款流水。副用例明确传 restore_dust=false，券单状态仍更新，余额不返。 |
| 4 | 从主站投递任务原样重投退款事件两次，并验证一次实际失败后的恢复 | 重投保持原 event_id。游戏最多返一次，余额和流水不重复。失败后重试最终能查到处理结果。核销事件在退款后迟到时，最终状态仍为 REFUNDED。 |
| 5 | 再跑 $5 运费券和另一预发账号的归属校验 | $5 券对真实预发运费业务生效，游戏扣款与应返金额都为 1,000 金粉。账号归属不一致时须拒绝结算并保留原状态。 |

逐单核对 **主站订单或运单状态 → 投递日志的 event_id → 游戏 coupon_redemptions.status → economy_ledger.ref_id 和 delta → 玩家余额**。在 D1 用游戏 CRD 单号查 coupon_redemptions.id 和 economy_ledger.ref_id，用事件号查 oopbuy_webhook_events.event_id。截图或日志用脱敏券码，记录两侧单号、余额、状态、流水条数和响应时间。

### 放量前仍需确认

- 当前游戏接收端先验证回调账号已绑定，随后只按券码查找兑换单，查询未同时约束券单归属。建议把解析后的游戏用户 ID 纳入券单匹配，并通过上表的双账号归属验收。 [当前券单查询](../functions/api/v1/webhook/oopbuy.js#L87)
- 已核销或退款的券单状态已入库，当前玩家券包仍从发放时快照渲染并展示复制券码。预发同时核对主站券码的实际可用状态，以及游戏端是否需要展示已用或退款。 [券包界面](../public/js/dust_modal.js#L116)
- 本地只验证了游戏接收及结算。在可访问主站代码中未定位到这两个事件的发送实现，双端实际预发投递尚未完成。放量以真实核销、退款、失败重试、归属校验、逐单对账均通过为准。
