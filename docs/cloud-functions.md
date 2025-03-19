# 云函数 API

30 个云函数，按领域分为 6 组。下表的出参按各函数实际返回字段列出。

## 统一约定

| 项 | 约定 |
| --- | --- |
| 调用方式 | `wx.cloud.callFunction({ name, data })` |
| 鉴权 | 云函数内 `cloud.getWXContext().OPENID`，**不信任前端传入的 openid** |
| 返回值 | `{ code: 0 \| 200, message, data }` 或 `{ success: boolean, message, ... }` |
| 错误处理 | 捕获异常后返回结构化错误，不抛出到前端（避免 `errMsg` 泄露内部信息） |
| 超时 | 默认 20s；批量删除类任务按批处理避免超时 |

## 函数清单

### 账户与鉴权

| 云函数 | 作用 | 入参 | 出参 | 调用方 |
| --- | --- | --- | --- | --- |
| `getOpenId` | 获取当前用户 `OPENID`（客户端直连数据库查自己记录时需要） | 无 | `{ openid, appid, unionid }` | `app.js`、商家端多处 |
| `login` | 返回 `OPENID / APPID / UNIONID`（基础能力） | 无 | 同上 | 按需接入 |
| `adminLogin` | 商家 / 骑手登录，校验角色 `admin` 或 `rider` | `username, password` | `{ code, message, data: { userId, username, role } }` | `admin/rider` |
| `adminManagerLogin` | 仅商家登录，校验角色 `admin` | `username, password` | 同上 | `admin/login` |
| `uploadAvatar` | 头像上传至云存储并更新用户记录（事务） | `avatarUrl` | `{ success, fileID, openid }` | 头像上传备用通道 |

> 密码校验：`SHA256(明文 + salt)` 与库中 `password` 比对；`status !== 1` 拒绝登录；失败统一返回「账号或密码错误」。

### 交易

| 云函数 | 作用 | 入参 | 出参 | 调用方 |
| --- | --- | --- | --- | --- |
| `createOrder` | 创建订单（`status=null` 待支付），生成业务订单号 | `nickname, address{building,room}, deliveryTime, deliveryMethod, items[], totalAmount, remark, qunhao` | `{ success, orderId, _id }` | `pages/checkout` |
| `updateStatus` | 支付成功后置 `status=false`（待配送） | `orderId` | `{ success }` | `pages/checkout`、`pages/order` |
| `deductBalance` | **事务**扣减余额并写 `balance_records` | `orderId, amount` | `{ success, newBalance }` | `pages/checkout` |
| `cancel_order` | 取消未支付订单（校验本人 + `status===null`） | `orderId` | `{ success }` | `pages/order` |
| `updateOrderStatus` | 待配送↔配送中；`'completed'` 时**搬迁到归档表** | `orderId, status(true \| false \| 'completed')` | `{ success, message }` | `admin/orders` |
| `getOrders` | 按状态 + 时间范围查订单（商家端） | `startTime, endTime, status` | 订单列表 + 总数 | `admin/orders` |
| `getDeliveringOrders` | 增量 + 分页查配送中订单 | `lastUpdateTime, page, pageSize` | `{ orders, hasMore }` | 商家看板（增量拉取） |
| `getCompletedOrders` | 增量查已完成订单 | `startTime, endTime, lastUpdateTime` | 订单列表 | 历史订单查询 |
| `clearCompletedOrders` | **定时**分批清理上月归档订单 | 定时触发 | `{ deletedCount, executionTime }` | 定时触发器（每月 1 日 03:00） |
| `createRechargeOrder` | 充值：写充值单 + 增加余额与积分 | `amount, pointsAdded` | `{ success, orderid }` | `me/recharge` |
| `getRechargeRecords` | 查询本人充值记录 | 无 | `{ success, data[] }` | `me/recharge` |

### 查询与统计

| 云函数 | 作用 | 入参 | 出参 | 调用方 |
| --- | --- | --- | --- | --- |
| `statistics` | 今日/本月营业额、订单量、待配送/配送中数量 | 无 | `{ success, data: { salesData, orderData } }` | `admin/statistics` |
| `trend-statistics` | 近 30 天按日聚合（`dateToString` 指定 `Asia/Shanghai`） | 无 | `{ dailyStats: [{ date, orderCount, totalAmount }] }` | 经营趋势数据 |

### 商品与运营

| 云函数 | 作用 | 入参 | 出参 | 调用方 |
| --- | --- | --- | --- | --- |
| `saveProduct` | 新增商品（含规格） | `name, description, price, image, category_id, specs[]` | `{ code, data }` | `admin/product` |
| `updateGoodsStatus` | 上架 / 下架 | `goodsId, status(0\|1)` | `{ code, message }` | `admin/goods`、`admin/search` |
| `deleteGoods` | 删除商品并清理云存储图片 | `goodsId, imageUrl` | `{ code, data }` | `admin/goods`、`admin/search` |
| `deleteCategory` | **事务**级联删除分类及其商品 + 图片 | `categoryId` | `{ deletedCategory, deletedGoods }` | `admin/category` |
| `banner` | 轮播图增删改查（`action` 路由），删除时清理图片 | `action, banner, id` | `{ success, data }` | `admin/banners`、`pages/home` |
| `createIndex` | 初始化 `goods.category_id` 索引（一次性运维） | 无 | `{ code, data }` | 手动调用 |

### 营销

| 云函数 | 作用 | 入参 | 出参 | 调用方 |
| --- | --- | --- | --- | --- |
| `coupon` | 我的券列表（按状态过滤）/ 领券 | `action: 'getUserCoupons' \| 'receive', status(0\|1\|2), couponId` | `{ code, data }` | `pages/coupon` |
| `couponStatus` | 领券中心的券状态 + **事务**领券 | `action: 'getCouponStatus' \| 'receiveCoupon', couponId` | `{ code, data }` | `pages/home` |
| `updateCouponStatus` | 核销券（写 `orderId / usedTime / 金额`） | `couponId, orderId, usedTime, orderAmount, discountAmount` | `{ success }` | `pages/checkout` |
| `generateInviteCode` | 生成 7 位邀请码（首次） | 无 | `{ inviteCode }` | `me/invite` |
| `getInviteStatus` | 查询邀请状态与人数 | 无 | `{ inviteCode, inviterCode, inviteCount }` | `me/invite` |
| `exchangeInviteCode` | 兑换邀请码（防刷四校验 + 双向发积分） | `inviteCode, exchangePoints, invitePoints` | `{ success, message }` | `me/invite` |

## 调用示例

```js
// 创建订单 + 余额支付
const { result: created } = await wx.cloud.callFunction({
  name: 'createOrder',
  data: { items, address, deliveryTime, deliveryMethod, totalAmount, remark, qunhao, nickname }
})

const { result: paid } = await wx.cloud.callFunction({
  name: 'deductBalance',
  data: { orderId: created._id, amount: finalAmount }
})

if (paid.success) {
  await wx.cloud.callFunction({ name: 'updateStatus', data: { orderId: created._id } })
}
```

## 部署注意

| 云函数 | 备注 |
| --- | --- |
| `clearCompletedOrders` | 必须上传 `config.json` 才会创建定时触发器 |
| `adminLogin` / `adminManagerLogin` | 依赖 `crypto`(Node 内置) / `crypto-js`，上传时选择"云端安装依赖" |
| `createIndex` | 只需执行一次；索引已存在时重复执行会报错，属正常 |
| 全部函数 | 运行时建议 Node.js 16 及以上（`wx-server-sdk` 最新版要求） |

---

进一步阅读：[数据模型](data-model.md) · [业务流程图](business-flows.md)
