# 部署指南

从零把项目跑到可以下单的完整步骤。预计 30–40 分钟。

## 0. 前置条件

| 项 | 要求 |
| --- | --- |
| 微信开发者工具 | 稳定版 1.06 以上 |
| 小程序账号 | 已注册并完成主体认证（个人主体也可，但**不能**接真实微信支付） |
| 云开发 | 已开通（新账号有免费额度，够演示使用） |
| Node.js | 18+（用于构建 Vant 与运行脚本） |

---

## 1. 导入项目

```bash
git clone <your-repo-url> ykf
cd ykf
```

1. 微信开发者工具 → **导入项目** → 目录选择仓库根目录；
2. AppID 填自己的（仓库中 `project.config.json` 的 `appid` 为 `touristappid` 占位）；
3. 若提示"未找到 `miniprogram_npm`"，先完成第 3 步。

---

## 2. 开通云开发并绑定环境

1. 工具栏点击 **云开发** → 开通 → 创建环境（例如 `dev`）；
2. 复制环境 ID（形如 `xxx-1a2b3c`）；
3. 打开 `miniprogram/config/index.js`：

```js
const ENV_ID = 'xxx-1a2b3c'   // ← 填这里；留空则使用开发者工具当前选中的环境
```

> 留空也可以：开发者工具右上角「云开发」菜单里选中的环境即为默认环境。

---

## 3. 构建 npm 依赖

```bash
cd miniprogram
npm install
```

回到开发者工具：**工具 → 构建 npm**。成功后会出现 `miniprogram/miniprogram_npm/@vant/weapp/`。

> 该目录按规范不纳入版本库（见 `.gitignore`）。

---

## 4. 创建数据库集合

云开发控制台 → **数据库** → 新建集合，依次创建：

```text
orders  orders_completed  recharge_orders  balance_records
goods   category  banners  coupons  user_coupons  points
users   admin     system_logs
```

### 权限设置（重要）

| 集合 | 权限 | 说明 |
| --- | --- | --- |
| `goods` `category` `banners` `coupons` `points` | **所有用户可读，仅创建者可写**（或"仅管理端可写"） | 客户端需要直连读 |
| `users` | **仅创建者可读写** | 客户端需更新本人的昵称、群号、头像 |
| `orders` `orders_completed` `user_coupons` `balance_records` `recharge_orders` | **仅创建者可读** | 所有写操作走云函数 |
| `admin` | **仅管理端可读写** | 存放密码哈希，禁止客户端读 |

---

## 5. 建立索引

部署完云函数后，在控制台调用一次 `createIndex`（或在云函数列表点"测试"）：

```json
// 测试参数
{}
```

它会为 `goods.category_id` 创建索引。数据量起来后建议补：

| 集合 | 索引字段 | 排序 |
| --- | --- | --- |
| `orders` | `status` + `updateTime` | 升序 + 降序 |
| `orders_completed` | `updateTime` | 降序 |
| `user_coupons` | `user_openid` + `status` | 升序 |
| `users` | `inviteCode` | 升序（唯一） |

---

## 6. 部署云函数

对 `cloudfunctions/` 下的**每个目录**右键 → **上传并部署：云端安装依赖（不上传 node_modules）**。

推荐顺序（先无依赖的、后有依赖的）：

```text
getOpenId → login → createOrder → updateStatus → deductBalance
→ updateOrderStatus → cancel_order → statistics → trend-statistics
→ saveProduct → updateGoodsStatus → deleteGoods → deleteCategory
→ banner → coupon → couponStatus → updateCouponStatus
→ generateInviteCode → getInviteStatus → exchangeInviteCode
→ createRechargeOrder → getRechargeRecords → uploadAvatar
→ adminLogin → adminManagerLogin → createIndex → clearCompletedOrders
```

### 定时触发器

`clearCompletedOrders/config.json` 已声明触发器：

```json
{ "triggers": [{ "name": "clearCompletedOrdersEvery5Days", "type": "timer", "config": "0 0 3 1 * *" }] }
```

上传该函数时会自动创建；若未生效，在云开发控制台 → 云函数 → `clearCompletedOrders` → **触发器** 手动添加一次。

---

## 7. 创建商家账号

`admin` 集合中的密码是 `SHA256(明文 + salt)`。用下面的脚本生成一条记录：

```bash
node -e "
const crypto = require('crypto');
const password = 'YourPassword123';
const salt = crypto.randomBytes(8).toString('hex');
const hash = crypto.createHash('sha256').update(password + salt).digest('hex');
console.log(JSON.stringify({ username: 'admin', password: hash, salt, role: 'admin', status: 1 }, null, 2));
"
```

把输出的 JSON 通过控制台"添加记录"写入 `admin` 集合。

骑手账号同理，把 `role` 改为 `"rider"`，登录入口用 `admin/rider/rider`。

---

## 8. 初始化业务数据

最少需要以下数据才能走通主流程：

### 分类（category）

```json
{ "category_name": "招牌主食", "description": "米饭类" }
```

### 商品（goods）

```json
{
  "name": "黄焖鸡米饭",
  "description": "微辣，附赠例汤",
  "price": 18,
  "image": "cloud://你的环境/.../huangmenji.jpg",
  "category_id": "上一步分类的 _id",
  "status": 1,
  "specs": [
    { "name": "份量", "values": [{ "value": "小份", "price": 0 }, { "value": "大份", "price": 2 }] },
    { "name": "加料", "values": [{ "value": "加蛋", "price": 1.5 }] }
  ],
  "createTime": "数据库 serverDate"
}
```

> 图片需先上传到云存储，`image` 填返回的 `fileID`（`cloud://` 开头）。

### 轮播图（banners）

```json
{ "imageUrl": "cloud://.../banner1.jpg", "order": 1 }
```

### 优惠券（coupons）

```json
{
  "name": "满20减5",
  "value": 5,
  "minPurchase": 20,
  "remainingQuantity": 500,
  "validFrom": "2025-01-01",
  "validTo": "2025-12-31",
  "status": "active"
}
```

### 积分商品（points）

```json
{ "name": "免费加蛋券", "points": 500, "stock": 100, "image": "cloud://.../egg.jpg", "status": "active" }
```

---

## 9. 联调自检清单

| # | 检查项 | 预期 |
| --- | --- | --- |
| 1 | 打开首页 | 轮播图正常、分类入口可见 |
| 2 | 进入点餐页 | 左侧分类、右侧商品、可加购物车 |
| 3 | 选规格加购 | 价格随规格变化 |
| 4 | 结算页选时间 | 只能选当前时间 15 分钟后的档位 |
| 5 | 领券 | 提示领取成功，券中心可见，库存 -1 |
| 6 | 余额支付 | 订单进入"待配送"，余额减少，`balance_records` 多一条 |
| 7 | 商家端登录 | `admin/orders` 能看到该订单 |
| 8 | 开始配送 → 完成 | 订单从 `orders` 搬到 `orders_completed` |
| 9 | 商家统计 | 今日营业额 +1 单 |
| 10 | 邀请码 | 生成 7 位码；他人兑换后双方积分增加 |

---

## 10. 常见问题

| 现象 | 原因 | 解决 |
| --- | --- | --- |
| 页面白屏、控制台报 `wx.cloud is not defined` | 基础库过低 | 详情 → 本地设置 → 调试基础库调到 2.20+ |
| `找不到模块 @vant/weapp` | 未构建 npm | `cd miniprogram && npm i` 后执行"构建 npm" |
| 云函数报 `Cannot find module 'wx-server-sdk'` | 上传时未选择云端安装依赖 | 重新上传并勾选"云端安装依赖" |
| 读取商品返回空 / 权限错误 | 集合权限未设为"所有用户可读" | 按第 4 节调整权限 |
| 领券提示"已领完" | `remainingQuantity` 为 0 或字段类型是字符串 | 改为 number 类型 |
| 商家登录始终失败 | `password` 未按 `SHA256(明文+salt)` 生成 | 用第 7 节脚本重新生成 |
| 定时任务不触发 | 未上传 `config.json` 或触发器未创建 | 控制台手动添加触发器 |
| 图片不显示 | `image` 存的是 http 链接而非 `cloud://` fileID | 重新上传到云存储并使用 fileID |

---

返回 [README](../README.md) · 继续阅读 [云函数 API](cloud-functions.md)
