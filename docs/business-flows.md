# 业务流程

本文按"用户能看到的动作"组织，每条流程都标注了**异常分支**——这是业务系统真正难写的部分。

---

## 1. 订单状态机

```mermaid
stateDiagram-v2
    state "待支付 (status = null)" as PENDING
    state "待配送 (status = false)" as PAID
    state "配送中 (status = true)" as DELIVERING
    state "已完成 (status = 'completed')" as DONE

    [*] --> PENDING : createOrder
    PENDING --> PAID : 支付成功
    PENDING --> [*] : 用户取消 cancel_order
    PAID --> DELIVERING : 商家/骑手「开始配送」
    DELIVERING --> DONE : 「确认送达」
    DONE --> [*] : 迁入 orders_completed
```

| 状态 | 用户可见 | 商家可见 | 可执行动作 |
| --- | --- | --- | --- |
| `null` 待支付 | 「待支付」Tab | 不可见 | 继续支付 / 取消订单 |
| `false` 待配送 | 「待配送」Tab | 待配送队列 | 商家开始配送 |
| `true` 配送中 | 「配送中」Tab | 配送中列表 | 确认送达 |
| `'completed'` 已完成 | 「已完成」Tab | 已完成列表（读归档表） | 查看详情 |

---

## 2. 下单 + 余额支付（主流程）

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant CO as 结算页
    participant CF as 云函数
    participant DB as 云数据库

    U->>CO: 选择时间窗 / 用券 / 填写备注
    U->>CO: 点击「余额支付」
    CO->>CO: 校验地址、时间、券门槛、余额充足
    CO->>CF: createOrder(items, address, deliveryTime, ...)
    CF->>DB: orders.add({ status: null, createTime })
    CF-->>CO: { _id, orderId }
    CO->>CF: deductBalance(orderId, amount)
    CF->>DB: startTransaction()
    CF->>DB: 查 users.balance，校验是否充足
    alt 余额不足
        CF->>DB: rollback()
        CF-->>CO: { success: false, message: '余额不足' }
        CO->>U: 弹窗引导去充值
    else 余额充足
        CF->>DB: users.balance -= amount
        CF->>DB: balance_records.add({ amount: -amount, type: 'payment' })
        CF->>DB: commit()
        CF-->>CO: { success: true, newBalance }
        CO->>CF: updateStatus(orderId) → status = false
        CO->>CF: updateCouponStatus(券) → 核销
        CO->>U: 支付成功 + 积分到账提示
    end
```

**异常与降级**

| 场景 | 处理 |
| --- | --- |
| 地址或时间未填 | 前端拦截，不发起任何请求 |
| 余额不足 | 事务回滚，弹窗引导充值，**不产生半成品订单扣款** |
| 扣款成功但 `updateStatus` 失败 | 订单停留在"待支付"，用户可在「待支付」Tab 重试或取消；资金流水已记录，可人工对账 |
| 券核销失败 | 主流程不回滚（订单已支付），提示"优惠券使用失败"，留待客服补发 |
| 用户连点 | `isSubmitting / isBalancePayLoading / isWechatPayLoading` 三标志位互斥 |

---

## 3. 微信支付分支（已预留，未接商户号）

代码中保留了完整的调用顺序，仅把最后一步替换为模拟：

```js
// pages/checkout/checkout.js
handleWechatPayment(orderId) {
  wx.showLoading({ title: '正在支付...' })
  setTimeout(async () => {                 // ← 接入真实支付时删除
    await updateStatus(orderId)            // 置为待配送
    await users.points += calculatePoints(finalAmount)
    await updateCouponStatus(orderId)      // 核销券
  }, 1500)
}
```

接入真实支付时的改造点：

1. 新增 `createPayment` 云函数：调用微信支付统一下单，返回 `payment` 参数；
2. 前端 `wx.requestPayment(payment)`；
3. 新增支付结果回调云函数：校验签名 → 幂等判断（`order_id` 唯一）→ 置状态 → 发积分 → 核销券；
4. **不要**在前端回调里改订单状态（可伪造），一切以服务端回调为准。

---

## 4. 取消订单

```mermaid
sequenceDiagram
    actor U as 用户
    participant CO as 订单页
    participant CF as 云函数 cancel_order
    participant DB as 云数据库

    U->>CO: 点击「取消订单」
    CO->>CF: cancel_order(orderId)
    CF->>DB: 查订单：_id + openid + status === null
    alt 条件不满足（已支付 / 非本人）
        CF-->>CO: { success: false, message: '订单状态不允许取消' }
    else 满足
        CF->>DB: orders.doc(id).remove()
        CF-->>CO: { success: true }
        CO->>U: 列表移除该订单
    end
```

约束：**只有 `status === null`（未支付）的订单允许取消**，且必须是本人订单。

---

## 5. 配送：商家 / 骑手视角

```mermaid
sequenceDiagram
    actor A as 商家/骑手
    participant AD as 商家端看板
    participant CF as 云函数
    participant DB as 云数据库

    A->>AD: 打开「待配送」
    AD->>CF: getDeliveringOrders({ lastUpdateTime, page, pageSize })
    CF->>DB: orders.where({ status: false, updateTime > lastUpdateTime })
    CF-->>AD: { orders, hasMore }
    A->>AD: 点击「开始配送」
    AD->>CF: updateOrderStatus({ orderId, status: true })
    CF->>DB: orders.update({ status: true, startDeliveryTime: now })
    A->>AD: 送达后点击「完成」
    AD->>CF: updateOrderStatus({ orderId, status: 'completed' })
    CF->>DB: orders.doc(id).get() → orders_completed.add() → orders.doc(id).remove()
```

**为什么看板用增量 + 分页**：午高峰订单量大，全量拉取会让首屏等待变长。携带 `lastUpdateTime` 后，无变更时返回空数组，前端直接复用缓存列表。

**乐观 UI**：点击"开始配送"后先本地改状态（按钮变灰 + 文案切换），再等服务端结果；失败则回滚并提示。相关代码见 `admin/orders/orders.js` 的 `rollbackOrder` 逻辑。

---

## 6. 领券

```mermaid
sequenceDiagram
    actor U as 用户
    participant CP as 领券中心
    participant CF as 云函数 couponStatus
    participant DB as 云数据库

    U->>CP: 打开领券页
    CP->>CF: { action: 'getCouponStatus' }
    CF->>DB: coupons.where({ status: 'active' })
    CF->>DB: user_coupons.where({ user_openid })
    CF-->>CP: 券列表 + isReceived / isExhausted 标记
    U->>CP: 点击「立即领取」
    CP->>CF: { action: 'receiveCoupon', couponId }
    CF->>DB: startTransaction()
    CF->>DB: 校验券状态 / 是否已领 / 库存 > 0
    CF->>DB: coupons.remainingQuantity -= 1
    CF->>DB: user_coupons.add({ _id: couponId_openid_ts, status: 'unused' })
    CF->>DB: commit()
    CF-->>CP: { code: 0, message: '领取成功' }
```

失败分支：券已下架 / 已领过 / 已领完，分别返回不同 `message`，前端统一 toast 提示。

---

## 7. 优惠券核销与抵扣规则

| 规则 | 实现 |
| --- | --- |
| 门槛判断 | `总金额 >= min_purchase` 才允许选择 |
| 抵扣上限 | `discountAmount = min(券面额, 订单金额)`，保证实付 ≥ 0 |
| 有效期 | 结算页二次校验 `expireTime / valid_to` |
| 一人一张 | 领取时按 `coupon_id + openid` 查重 |
| 核销留痕 | 写入 `orderId / usedTime / orderAmount / discountAmount` |

---

## 8. 充值

```mermaid
sequenceDiagram
    actor U as 用户
    participant RC as 充值页
    participant CF as 云函数
    participant DB as 云数据库

    U->>RC: 选择档位（50/100/200/300/500/1000）
    RC->>CF: createRechargeOrder({ amount, pointsAdded })
    CF->>DB: recharge_orders.add({ openid, amount, pointsAdded, status: 'success' })
    CF->>DB: users.update({ balance: inc(amount), points: inc(pointsAdded) })
    CF-->>RC: { success: true, orderid }
    U->>RC: 切到「充值记录」Tab
    RC->>CF: getRechargeRecords()
    CF-->>RC: 记录列表
```

充值档位与赠送比例配置在页面常量 `rechargeOptions` 中，调整比例不需要改云函数。

---

## 9. 邀请裂变

```mermaid
sequenceDiagram
    actor A as 老用户
    actor B as 新用户
    participant CF as 云函数
    participant DB as 云数据库

    A->>CF: generateInviteCode()
    CF->>DB: 若 users.inviteCode 不存在则生成 7 位码并写回
    CF-->>A: { inviteCode }
    B->>CF: exchangeInviteCode({ inviteCode, exchangePoints, invitePoints })
    CF->>DB: 校验：未兑换过 / 储值 ≥ 1 元 / 非自己的码 / 码存在
    CF->>DB: 被邀请人：inviterCode = code, points += exchangePoints
    CF->>DB: 邀请人：inviteCount += 1, points += invitePoints
    CF-->>B: { success: true }
```

**为什么要求"储值 ≥ 1 元"**：纯免费注册即可裂变会被批量薅羊毛。加一道极低的储值门槛，把"真实用户"与"刷子"分开，同时不影响正常用户。

**为什么邀请码要剔除易混字符**：邀请码会被口头传播、手抄、在群里截图传播，`0/O`、`1/I` 的误读会造成大量无效兑换。字符集限定为 `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`。

---

## 10. 积分体系

| 环节 | 规则 | 位置 |
| --- | --- | --- |
| 获取（消费） | 基础 6 倍，每满 100 元 +1 倍，封顶 20 倍；`floor(金额) × 倍率`，单笔上限 10000 | `checkout.js` `calculatePoints()` |
| 获取（充值） | 按档位赠送，比例 8%→18% 递增 | `recharge.js` `rechargeOptions` |
| 获取（邀请） | 邀请人与被邀请人各得积分 | `exchangeInviteCode` |
| 消费 | 积分商城按 `points` 定价兑换，库存与积分在同一事务内变更 | `me/points` |

---

## 11. 异常兜底策略一览

| 异常 | 兜底手段 |
| --- | --- |
| 弱网 / 接口失败 | 首屏读本地缓存；轮播图请求失败时降级读过期缓存 |
| 云函数冷启动慢 | 非关键数据延迟 2s 加载；页面先渲染骨架内容 |
| 重复点击 | 三标志位互斥 + `wx.showLoading({ mask: true })` |
| 图片 404 | `binderror` 回退到本地默认图（`handleImageError`） |
| 数据不一致 | 资金类操作走事务；状态流转只改必要字段，避免覆盖并发写 |
| 历史订单被改价影响 | 订单保存商品与规格快照 |

---

进一步阅读：[数据模型](data-model.md) · [云函数 API](cloud-functions.md)
