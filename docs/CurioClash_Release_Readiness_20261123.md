# 奇珍对撞正式上线核对

2026-11-23 · 以当前本地代码及生产负责人反馈为准

**生产库已迁移至 0013，最新版代码尚未部署。** 对外发布还需要补齐 0014、验收线上候选版本，并完成注销提示与值守准备。Oopbuy 主站联运单独验收，真券仍有归属、退款和券包状态问题。

## 1. 已确认

| 项目 | 结论 | 依据 |
| --- | --- | --- |
| 本地候选代码 | 本轮重跑 **41/41 通过**，包含真券事务并发与回滚、UTC+8 零点和周一切换、SSR/UR 同体型加攻。另有 300 场旧版对局冒烟及旧日志迁移测试通过。 | [全栈验收脚本](../tests/v1_e2e.mjs) · [稀有度实装复核](CurioClash_Card_Rarity_Balance_20261123.md) |
| 现有线上版本 | 浏览器能打开公开预览首页，撬箱、对战、游乐场、馆藏和奖励入口正常渲染。生产负责人确认最新版尚未部署。 | [现有公开入口](https://curio-phase0-test.pages.dev/) |
| 生产迁移 | 生产负责人确认执行至 `0013_v13_v14_growth_boss_cup.sql`。本地用独立 SQLite 从 0013 升至 0014，新增两张表，已有测试券池记录保留。重复执行 0014 也通过。 | [0014 迁移](../migrations/0014_economy_ledger_and_redemptions.sql) |
| 卡池及图床配置 | 本地前后端 24,081 个藏品编号全部一致。24,067 张配置 R2 路径，14 张走 Met 原图兜底。线上图源和战报导图需要抽检。 | [卡池索引](../functions/_data/catalog_compact.json) · [图鉴摘要](../public/data/catalog_summary.json) |
| 版本身份 | 当前目录无 Git 元数据。以 `functions/`、`public/`、`migrations/`、`schema.sql` 和 `wrangler.toml` 下的 153 个非隐藏文件为此次复核快照。 | 路径与逐文件摘要组合的 SHA-256 为 `d74e2ff03977526a166aff757f01108783a2561a634071599ab9b2b5f56c4fec`。 |

## 2. 纯玩法对外上线

| 优先级 | 还差什么 | 通过标准 | 负责人 |
| --- | --- | --- | --- |
| P0 | 发布目标和数据库 | 明确正式入口、Pages 项目、目标 D1。逐项核对 Preview 与 Production 的数据库和环境变量，关闭模拟登录、模拟支付及无密回调。确认生产目标仍为 0013 后，仅应用 0014。 | 游戏端、运维 |
| P0 | 候选版本端到端验收 | 在独立预发验收新老存档、开箱、展柜、完整盲斗、领奖、金粉兑换游戏道具、退出和恢复。核对 UTC+8 首个切日、SSR/UR 的条件攻击与新版开箱排版。桌面 Chrome、iOS Safari、Android 实机各跑关键路径。R2 和原图兜底各抽查图片及战报 PNG。 | 游戏端、测试 |
| P0 | 存档注销结果与用户说明 | 目前前端未检查接口成功就清恢复码并显示“删除全部账户数据”。后端删除玩家主档并尝试取消未成交礼物或换卡，历史记录仍需单独定义处理口径。上线前使成功和失败提示与实际结果一致，并确认隐私、存档恢复与客服入口。 | 游戏端、产品 |
| P0 | 明确纯玩法范围 | 如果主站尚未联调，正式入口先提供游戏内玩法和游戏内兑换。上线前明确隐藏未开放的主站任务、真券入口，并控制新发券。当前 `STRICT_COUPON_POOL` 只影响管理端回显，不能暂停真券发放。 | 游戏端、运营 |
| P1 | 值守、告警和回滚 | 定好值守与回滚负责人。发布窗口跟踪首页建档、开箱、结算、兑换的错误率与延时，核对余额或奖品异常能定位到业务单。保存上一个可回滚的 Pages 部署及 D1 恢复点。 | 运维、测试 |

依据 [注销接口](../functions/api/v1/account-delete.js#L11) · [注销文案及响应处理](../public/js/shop_view.js#L259) · [后台券池标志](../functions/api/v1/admin-coupons.js#L54) · [Pages 环境绑定](https://developers.cloudflare.com/pages/functions/bindings/)。

### 从现有生产版本升级

1. 确认 Cloudflare 中当前正式入口的数据库 ID 与本次目标一致，记录旧部署、当前 D1 恢复点和关键表状态。现有 `wrangler.toml` 只列一套 `DB` 绑定，项目名带 `test` 无法证明库已隔离。
2. 仅执行 `migrations/0014_economy_ledger_and_redemptions.sql`。它增建 `economy_ledger`、`coupon_redemptions` 及索引。README 的步骤停在 0013。另有旧方案建议直接执行全部 Wrangler 迁移，本地实测空库缺初始表，采用 `schema.sql` 后再重跑早期迁移又会出现重复列。
3. 用同一候选版本发布静态前端和 Pages Functions，复查版本与生产冒烟记录。首次启用 UTC+8 日界线时优先安排在 **UTC+8 08:00 至当日 24:00 前**，这段时间和旧 UTC 日键相同。发布后观察首个日切。
4. 出现重大功能故障时，优先使用 Pages 代码回滚，并独立核对数据。做 D1 恢复前需要确认恢复点后的新建存档、发奖、兑换与外部券事件如何补回。

依据 [Wrangler 配置](../wrangler.toml) · [README 原有发布步骤](../README.md#L95) · [D1 迁移记录](https://developers.cloudflare.com/d1/reference/migrations/) · [Pages 回滚](https://developers.cloudflare.com/pages/configuration/rollbacks/) · [D1 恢复点](https://developers.cloudflare.com/d1/reference/time-travel/)。

## 3. Oopbuy 绑定、任务和真券单独验收

| 优先级 | 还差什么 | 通过标准 |
| --- | --- | --- |
| P0 | 正式 OAuth 与业务事件 | 主站确认实际回调注册和 OpenID／内部用户 ID 口径。预发跑 PC、H5、App WebView 登录，验证游客并档、老客识别和重复绑定。用实际订单和运单触发首单及发货奖励，确认重试、迟到和 UTC+8 跨日归属。当前任务按接收时玩家的业务日登记。 |
| P0 | 核销和退款账号归属 | 接收端已验签和匹配绑定账号。券单查询仍只看券码和券单状态。补齐券单与该账号的归属约束，使用两账号验证归属不符时状态、余额、流水均保持原值。 |
| P0 | 退款字段、券包和停发开关 | 当前 `restore_dust` 做真值转换，应严格校验布尔值。券包仍按发放快照显示和允许复制，补齐已用、已退、过期提示以及退款后的可用性口径。建立独立停发开关，保证暂停新发券后已发券的核销与退款仍能处理。 |
| P0 | 双端真实预发对账 | $1 和 $5 各走一次实际预发兑换、核销、退款和失败重试。保留主站单号、事件 ID、游戏券单、流水数量及余额前后值。当前本地回归验证了接收方。在可见的 `kaimaikeji_aps_boot_new` 快照里未找到对应的发送实现，发送和补投仍需主站团队确认。 |
| P0 | 发券规则与预算 | 主站和运营确认门槛、适用订单、有效期、是否补回周额度及批次预算。当前代码执行绑定、活跃度和分券种周限，计划中的“$1 限新客一次”“$5 定向待发包裹”“活动预算”还需要运营或后端控制。 |

依据 [回调券单匹配](../functions/api/v1/webhook/oopbuy.js#L87) · [退款字段及结算](../functions/api/v1/webhook/oopbuy.js#L119) · [订单任务归日](../functions/api/v1/webhook/oopbuy.js#L203) · [玩家券包](../public/js/dust_modal.js#L116) · [兑换资格](../functions/api/v1/dust-exchange.js#L208) · [主站预发联调](CurioClash_V312_Oopbuy_Staging_Test_20261123.md) · [金粉运营方案](CurioClash_GoldDust_Operations_Plan_20261123.md)。

## 放行判断

**先完成 0014 和新版发布准备，再验收游戏候选版本。** 纯玩法通过真机、注销和回滚准备后可先公开。Oopbuy 真券等归属、停发及双端账务证据齐全后，按批次小流量开放。生产实际绑定、告警配置、最新版真机和主站真实回调尚未验收。
