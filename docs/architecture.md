# 架构设计

## 1. 总体形态

这是一个**无自建服务端**的全栈小程序：所有可信逻辑运行在微信云函数里，数据落在云数据库，文件落在云存储。

```text
┌──────────────────────────────────────────────────────────────┐
│ 微信客户端                                                    │
│                                                              │
│  用户端主包 (pages/*)        商家端分包 (admin/*)   骑手端      │
│  ├ 首页 / 点餐 / 搜索        ├ 订单看板              └ 仅配送    │
│  ├ 商品详情 / 结算           ├ 商品 / 分类 / 轮播               │
│  └ 订单 / 我的               └ 券 / 积分 / 统计                 │
│                                                              │
│  公共设施：app.globalData（购物车、用户态）                     │
│            config/index.js（环境 ID、营业时间、积分倍率）        │
└───────────────┬──────────────────────────────────────────────┘
                │ wx.cloud.callFunction（鉴权由微信注入 OPENID）
                │ wx.cloud.database（仅只读集合）
┌───────────────▼──────────────────────────────────────────────┐
│ 微信云开发                                                     │
│                                                              │
│  云函数层（30 个）                                             │
│  ├ 交易：createOrder / deductBalance / updateStatus /          │
│  │       cancel_order / updateOrderStatus                      │
│  ├ 营销：coupon / couponStatus / updateCouponStatus /          │
│  │       generateInviteCode / exchangeInviteCode / getInviteStatus │
│  ├ 商品：saveProduct / updateGoodsStatus / deleteGoods /       │
│  │       deleteCategory / banner / createIndex                 │
│  ├ 账户：createRechargeOrder / getRechargeRecords / uploadAvatar │
│  ├ 查询：getOrders / getDeliveringOrders / getCompletedOrders / │
│  │       getOpenId / login / adminLogin / adminManagerLogin     │
│  └ 统计：statistics / trend-statistics / clearCompletedOrders   │
│                                                              │
│  数据层：云数据库 13 集合（含事务与聚合管道）                     │
│  文件层：云存储（商品图、头像、轮播图）                           │
│  调度层：定时触发器（每月归档清理）                               │
└──────────────────────────────────────────────────────────────┘
```

## 2. 分层职责

| 层 | 职责 | 不做什么 |
| --- | --- | --- |
| 页面层 `pages / admin / me` | 渲染、交互、表单校验、乐观 UI、缓存读写 | 不直接扣钱、不直接改订单状态 |
| 应用层 `app.js` + `config` | 云环境初始化、全局购物车与用户态、非关键数据延迟加载 | 不承载业务规则 |
| 云函数层 | 鉴权（`getWXContext`）、事务、聚合、权限校验、文件清理 | 不做 UI 相关计算 |
| 数据层 | 存储、索引、事务、聚合 | — |

**边界原则**：凡是修改资金、库存、订单状态的操作，必须在云函数中完成；凡是只读且不敏感的展示数据，允许客户端直连云数据库，以节省一次函数调用与冷启动开销。

## 3. 在哪些地方做了"客户端直连"

| 场景 | 方式 | 原因 |
| --- | --- | --- |
| 首页轮播图 | 云函数 `banner(action=list)` | 管理端写入后需要统一入口，读端顺带复用 |
| 商品列表 / 详情 | 客户端直连 `goods`（只读集合） | 高频、只读、数据量小，省一次调用 |
| 分类 | 客户端直连 `category` | 同上，且缓存 14 天 |
| 用户余额 / 积分 | 客户端直连 `users`（`.field()` 投影） | 只读自己的记录，配合缓存 |
| 订单列表 | 云函数（`getDeliveringOrders` 等） | 需要增量与分页逻辑，且要跨集合读归档表 |
| 下单 / 支付 / 领券 / 充值 | 云函数 | 涉及资金与库存，必须可信执行 |

## 4. 一次下单的完整调用链

```text
[用户端] checkout.js
  ├─ 校验：地址、时间窗、优惠券门槛
  ├─ callFunction createOrder           → orders.add(status=null)
  ├─ 余额支付分支：
  │    ├─ callFunction deductBalance    → 事务：users.balance -= amount
  │    │                                  + balance_records.add()
  │    ├─ callFunction updateStatus     → orders.status = false
  │    └─ callFunction updateCouponStatus → user_coupons.status = used
  └─ 微信支付分支（预留）：
       └─ 当前为 1.5s 模拟 → updateStatus + 发积分 + 核销券
```

**为什么先建单再支付**：即使支付环节失败，也留下一条可追溯的待支付订单，用户可以继续支付或取消；由「待支付」Tab 的取消入口或后续超时任务收敛，避免"钱付了单没了"或"单建了没人管"。

## 5. 冷热数据分离

| 表 | 角色 | 写入时机 | 读场景 |
| --- | --- | --- | --- |
| `orders` | 热表，只存在途订单 | 下单时写入，状态变更时更新 | 商家看板、用户订单列表前三个 Tab |
| `orders_completed` | 冷表，已完成归档 | 订单完成时整体搬迁 | 统计、趋势、历史订单查询 |

```text
updateOrderStatus(status='completed'):
  1. orders.doc(id).get()            → 读取完整订单快照
  2. orders_completed.add(order)     → 写入归档（保留全部字段 + completeTime）
  3. orders.doc(id).remove()         → 从热表移除
```

这一步不做会怎样：`orders` 无限增长，商家看板的查询与分页会随经营时间线性变慢，最终触发云数据库单次查询上限。

## 6. 定时任务

`clearCompletedOrders` 通过 `config.json` 声明定时触发器：

```json
{ "triggers": [{ "name": "clearCompletedOrdersEvery5Days", "type": "timer", "config": "0 0 3 1 * *" }] }
```

- 触发时间：每月 1 日 03:00（`cron` 六段式：秒 分 时 日 月 周）；
- 处理范围：上一个自然月内完成的订单；
- 删除方式：每批 100 条循环删除，规避云函数 20s 超时与单次删除上限；
- 幂等性：以 `completeTime` 区间为条件，重复执行不会误删区间外数据。

## 7. 成本与配额视角

| 资源 | 用量特征 | 控制手段 |
| --- | --- | --- |
| 云函数调用 | 每次下单约 3–4 次调用 | 只读数据走客户端直连，减少调用次数 |
| 云数据库读 | 首页/分类为高频读 | 本地缓存 12h–14d，命中后零读 |
| 云数据库写 | 集中于下单与状态流转 | 状态流转只更新必要字段 |
| 云存储 | 商品图、头像 | 删除商品/分类时同步 `deleteFile`，避免存储泄漏 |
| 出流量 | 商品图较大 | 商品图存云存储 `fileID`，由 CDN 分发 |

## 8. 扩展点

| 想加的能力 | 应该改哪里 | 不需要动的地方 |
| --- | --- | --- |
| 接真实微信支付 | 新增 `createPayment` 云函数 + 支付回调云函数；`checkout.js` 的两个分支之一 | 订单模型、配送流程 |
| 增加"预约次日达" | `checkout.js` 的时间窗生成逻辑 | 状态机 |
| 增加"满减阶梯" | `coupons` 增加规则字段 + 结算页计算函数 | 券库存与核销流程 |
| 增加"配送费按距离" | `orders` 增加 `deliveryFee`；结算页计算 | 订单状态与归档 |
| 换 UI 框架 | 仅 `pages` 层 | 云函数与数据模型 |

---

进一步阅读：[数据模型](data-model.md) · [业务流程](business-flows.md) · [性能优化](performance.md)
