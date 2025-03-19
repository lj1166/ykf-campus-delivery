# 数据模型

云数据库共 13 个集合。所有集合均以 `_id` 为文档主键，时间字段统一使用**毫秒时间戳**（少数使用 `db.serverDate()`），避免时区解析歧义。

## 1. 集合总览

| 集合 | 领域 | 写入方 | 读方 | 生命周期 |
| --- | --- | --- | --- | --- |
| `orders` | 交易 | 云函数 | 云函数 / 客户端 | 在途，完成后迁出 |
| `orders_completed` | 交易 | 云函数 | 云函数 | 归档，按月清理 |
| `recharge_orders` | 交易 | 云函数 | 云函数 | 长期 |
| `balance_records` | 交易 | 云函数（事务） | 云函数 | 长期，用于对账 |
| `goods` | 商品 | 云函数 | 客户端 / 云函数 | 长期 |
| `category` | 商品 | 客户端（管理端） | 客户端 | 长期 |
| `banners` | 商品 | 云函数 | 云函数 | 长期 |
| `coupons` | 营销 | 客户端（管理端） | 云函数 / 客户端 | 长期 |
| `user_coupons` | 营销 | 云函数（事务） | 云函数 | 长期 |
| `points` | 营销 | 客户端（管理端） | 客户端 / 云函数 | 长期 |
| `users` | 用户 | 云函数 + 客户端（本人） | 客户端 / 云函数 | 长期 |
| `admin` | 用户 | 人工维护 | 云函数 | 长期 |
| `system_logs` | 运维 | （预留） | — | 预留 |

---

## 2. 字段定义

### orders / orders_completed

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `_id` | string | 文档 ID（云函数返回给前端用于后续操作） |
| `order_id` | string | 业务订单号：`时间戳 + 4 位随机数` |
| `openid` | string | 下单用户 `OPENID` |
| `nickname` | string | 下单时昵称快照 |
| `address` | object | `{ building: 宿舍楼, room: 门牌号 }` |
| `deliveryTime` | number | 期望送达时间（毫秒时间戳） |
| `deliveryMethod` | string | `外卖` / `自提` |
| `items` | array | `[{ name, selectedSpecs }]`，**价格快照** |
| `totalAmount` | number | 商品总额（未减券） |
| `remark` | string | 备注，≤100 字，云函数侧 `trim()` |
| `qunhao` | string | 所属微信群号，用于商家按群出餐 |
| `status` | `null` \| `boolean` \| `'completed'` | 见状态机 |
| `createTime` | number | 下单时间 |
| `updateTime` | number | 最后更新时间（**增量同步依据**） |
| `startDeliveryTime` | number | 开始配送时间（`status=true` 时写入） |
| `completeTime` | number | 完成时间（仅归档表） |

> 状态取值对应四个业务阶段：`null` 表示未支付（字段初值），`false` 待配送，`true` 配送中，`'completed'` 已完成并归档。语义与流转见 [业务流程图](business-flows.md)。

### users

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `_openid` | string | 用户唯一标识（微信自动写入） |
| `nickName` | string | 昵称，客户端可改 |
| `avatarFileID` | string | 云存储文件 ID |
| `balance` | number | 余额（元），**只能由云函数事务修改** |
| `points` | number | 积分 |
| `coupons` | number | 持券数量（展示用计数） |
| `dormitoryNum` | string | 宿舍楼 |
| `roomNumber` | string | 门牌号 |
| `qunhao` | string | 微信群号 |
| `inviteCode` | string | 我的邀请码（7 位） |
| `inviterCode` | string | 我使用的邀请码（只能设置一次） |
| `inviteCount` | number | 我邀请成功的人数 |
| `exchangeTime` | serverDate | 邀请码兑换时间 |
| `createTime` / `updateTime` | serverDate | — |

### coupons（券模板）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `name` | string | 券名 |
| `value` | number | 抵扣金额（元） |
| `minPurchase` | number | 使用门槛 |
| `remainingQuantity` | number | 剩余库存（**领券事务中原子递减**） |
| `validFrom` / `validTo` | string | 有效期，`YYYY-MM-DD` |
| `status` | string | `active` / `inactive` |

### user_coupons（用户券）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `_id` | string | `couponId_openid_timestamp`，天然幂等键 |
| `user_openid` | string | 归属用户 |
| `coupon_id` | string | 券模板 ID |
| `name` / `value` / `min_purchase` | — | 领取时的**规则快照** |
| `valid_from` / `valid_to` | string | 有效期快照 |
| `issued_at` | serverDate | 领取时间 |
| `status` | string | `unused` / `used` |
| `usedTime` | number | 核销时间 |
| `orderId` | string | 核销订单 |
| `orderAmount` / `discountAmount` | number | 核销时的金额留痕 |

> 「过期」不落库，由查询条件 `valid_to < 今天` 实时判定，避免定时任务全表扫描。

### goods

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `name` | string | 商品名 |
| `description` | string | 描述（也参与搜索） |
| `price` | number | 基础价 |
| `image` | string | 云存储 fileID |
| `specs` | array | 规格组：`[{ name, type, values: [{ value, price }] }]` |
| `category_id` | string | 所属分类（**已建索引**） |
| `status` | number | `1` 上架 / `0` 下架 |
| `createTime` / `updateTime` | serverDate | — |

### category / banners / points

| 集合 | 关键字段 |
| --- | --- |
| `category` | `category_name`、`description` |
| `banners` | `imageUrl`、`order`（升序展示）、`createTime` |
| `points` | `name`、`image`、`points`（兑换所需积分）、`stock`、`status` |

### recharge_orders / balance_records

| 集合 | 关键字段 |
| --- | --- |
| `recharge_orders` | `openid`、`amount`、`pointsAdded`、`status: 'success'`、`createTime` |
| `balance_records` | `openid`、`orderId`、`amount`（负数为支出）、`type: 'payment'`、`remark`、`createTime` |

`balance_records` 是资金对账的**唯一事实来源**：任何余额变动都应在这里留下一条记录，且与 `users.balance` 在同一事务内提交。

### admin

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `username` | string | 登录名 |
| `password` | string | `SHA256(明文 + salt)` 十六进制 |
| `salt` | string | 每账号独立随机盐 |
| `role` | string | `admin`（商家） / `rider`（骑手） |
| `status` | number | `1` 启用 / 其余禁用 |

---

## 3. 索引

| 集合 | 字段 | 类型 | 原因 |
| --- | --- | --- | --- |
| `goods` | `category_id` | 普通 | 分类页按分类查商品（由 `createIndex` 云函数创建） |
| `orders` | `status` + `updateTime` | 复合 | 看板按状态筛选 + 增量拉取 |
| `orders_completed` | `updateTime` | 普通 | 统计与趋势按月/日聚合 |
| `user_coupons` | `user_openid` + `status` | 复合 | 我的券列表 |
| `users` | `_openid` | 默认唯一（系统） | 用户查询 |
| `users` | `inviteCode` | 普通 | 邀请码反查邀请人 |

> 云开发默认对 `_id` 建索引，`_openid` 由系统处理。索引创建方式见 [部署指南](setup.md)。

---

## 4. 权限配置

云数据库权限在控制台按集合配置，本项目依赖以下组合：

| 集合 | 权限 | 理由 |
| --- | --- | --- |
| `goods` `category` `banners` `coupons` `points` | 所有用户可读，仅管理端可写 | 展示数据，客户端直连读 |
| `users` | 仅创建者可读写 | 客户端需更新本人 `nickName` / `qunhao` / `avatarFileID` |
| `orders` `orders_completed` `user_coupons` `balance_records` `recharge_orders` | 仅创建者可读，客户端不可写 | 写操作全部走云函数（云函数不受此限制） |
| `admin` | 仅管理端可读 | 避免密码哈希外泄 |

---

## 5. 一致性约束

| 约束 | 保障方式 |
| --- | --- |
| 余额不为负 | `deductBalance` 事务内先查后扣 |
| 券不超发 | 领券事务内校验 `remainingQuantity` 并原子递减 |
| 一人一券 | `user_coupons` 以 `couponId_openid_timestamp` 为主键 + 领取前查重 |
| 一期一邀请 | `inviterCode` 一旦写入即拒绝再次兑换 |
| 订单金额可复原 | 订单保存 `items` 与 `specs` 快照，不引用商品当前价格 |
| 归档不丢单 | 先写归档表、成功后再删热表 |

---

## 6. 示例文档

```json
// orders（待配送）
{
  "_id": "a1b2c3d4e5",
  "order_id": "17356896000001234",
  "openid": "oXXXX-xxxxxxxxxxxxxxxxxx",
  "nickname": "小李",
  "address": { "building": "3号楼", "room": "412" },
  "deliveryTime": 1735693200000,
  "deliveryMethod": "外卖",
  "items": [
    { "name": "黄焖鸡米饭", "selectedSpecs": [{ "name": "份量", "value": "大份", "price": 2 }] }
  ],
  "totalAmount": 22,
  "remark": "不要香菜",
  "qunhao": "3号楼外卖群",
  "status": false,
  "createTime": 1735689600000,
  "updateTime": 1735689660000
}
```

---

进一步阅读：[业务流程](business-flows.md) · [架构设计](architecture.md)
