# 校园点餐配送系统 · 微信小程序云开发全栈实现

> 面向高校宿舍场景的「点餐 + 配送」小程序：用户下单、商家接单、骑手配送、数据看板，一条完整业务闭环。
> 服务端不依赖任何自建服务器，全部跑在微信云开发（云函数 / 云数据库 / 云存储 / 定时触发器）上。

![Platform](https://img.shields.io/badge/platform-WeChat%20MiniProgram-07C160?logo=wechat&logoColor=white)
![Backend](https://img.shields.io/badge/backend-CloudBase%20%2B%20CloudFunctions-0052D9)
![UI](https://img.shields.io/badge/UI-Vant%20Weapp-1989FA)
![Pages](https://img.shields.io/badge/pages-24-4B5563)
![Cloud Functions](https://img.shields.io/badge/cloud%20functions-30-4B5563)
![License](https://img.shields.io/badge/license-MIT-blue)

---

## 目录

- [一分钟了解这个项目](#一分钟了解这个项目)
- [业务背景：为什么不是"又一个外卖 Demo"](#业务背景为什么不是又一个外卖-demo)
- [业务 → 技术：需求翻译对照表](#业务--技术需求翻译对照表)
- [功能矩阵](#功能矩阵)
- [界面预览](#界面预览)
- [技术架构](#技术架构)
- [核心设计](#核心设计)
- [性能优化](#性能优化)
- [数据模型](#数据模型)
- [快速开始](#快速开始)
- [目录结构](#目录结构)
- [工程实现说明](#工程实现说明)
- [文档索引](#文档索引)
- [License](#license)

---

## 一分钟了解这个项目

| 维度 | 说明 |
| --- | --- |
| **业务形态** | 校园/宿舍集中配送：用户按「宿舍楼 + 门牌」下单，商家统一出餐，骑手按时间段批量配送 |
| **三端一体** | 用户端（8 页）+ 商家端（12 页）+ 个人中心（4 页），共用一套云函数 |
| **开发时间** | 2025 年 3 月 |
| **服务端** | 30 个云函数、13 个数据库集合、1 个定时归档任务，零自建服务器 |
| **前端规模** | 约 1.79 万行（js/wxml/wxss）；主包构建后 ≈ 0.81 MB（业务源码 0.31 MB + Vant 0.50 MB），分包 193 KB + 40 KB |
| **支付方式** | 余额支付（数据库事务，含流水）+ 微信支付（**已预留完整链路，未接真实商户号**） |
| **营销能力** | 满减券（限量库存）、积分倍率、积分商城、充值送积分、邀请码裂变 |
| **性能手段** | 分包 + 按需注入、分层本地缓存、增量同步、冷热分表、字段投影、索引、定时归档 |

> **关于微信支付**：`pages/checkout` 中的微信支付分支保留了「创建订单 → 拉起支付 → 回调置为待配送 → 发积分 → 核销券」的完整调用顺序，仅把 `wx.requestPayment` 换成了 1.5s 的模拟延时，接入真实商户号时只需要补一个「统一下单云函数 + 支付结果回调」。这样做的目的是让项目可以在**不依赖真实商户资质**的前提下完整体验。

---

## 业务背景：为什么不是"又一个外卖 Demo"

真实起点不是"做个外卖 App"，而是这样一段运营场景：

1. 校园宿舍楼之间距离远，学生午饭靠**微信群里接龙**下单，商家手工统计；
2. 接龙消息刷屏、地址靠手打、金额靠心算，**错单漏单率高**；
3. 群主（也是商家）每天要手工汇总营业额，**没有任何数据沉淀**。

所以这个系统的核心不是"商品列表 + 购物车"，而是把**接龙这种口头契约变成结构化订单**：

- 把「哪个群」变成订单字段 `qunhao`，让商家按群聚合出餐；
- 把「宿舍楼 + 门牌」变成结构化地址，让骑手按楼栋批量配送；
- 把「几点送到」变成 15 分钟粒度的时间窗，避免出餐与运力错配；
- 把「记得给我留一份」变成限时优惠券与积分，拉复购；
- 把「今天卖了多少」变成定时归档 + 聚合统计看板。

这些才是业务真正付费的部分，也是下面所有技术设计的出发点。

---

## 业务 → 技术：需求翻译对照表

这一节是本项目最想展示的能力：**把模糊的业务诉求翻译成可落地的数据模型、状态机和接口**。

| # | 业务原话 | 翻译出的技术方案 | 落地位置 |
| --- | --- | --- | --- |
| 1 | "学生下单要能选几点送到，商家好排产" | 15 分钟粒度时间窗，营业时间 08:00–22:00；今天只开放「当前时间 +15min」之后的档位，跨天自动切换为全天档位；时间戳统一存储，规避 iOS `new Date('YYYY-MM-DD')` 解析差异 | `pages/checkout/checkout.js` `generateTimeOptions()` |
| 2 | "订单越来越多，商家后台打开越来越慢" | **冷热分表**：进行中的订单留在 `orders`，完成后整体迁入 `orders_completed`；看板只查热表，统计只查归档表；归档表按月份窗口定时清理 | `cloudfunctions/updateOrderStatus`、`clearCompletedOrders` |
| 3 | "优惠券发 500 张，不能被超领" | 券模板 `coupons` 维护 `remainingQuantity`，领券走数据库**事务**：校验 → 扣库存 → 写用户券，任一步失败回滚；同时用 `coupon_id + openid` 做幂等去重 | `cloudfunctions/couponStatus`、`coupon` |
| 4 | "余额是预充值的钱，扣错了要出事" | 扣款走事务 + `balance_records` 双向流水（金额、类型、关联订单、备注），余额变动可追溯、可对账 | `cloudfunctions/deductBalance` |
| 5 | "让老客带新客，但别被薅羊毛" | 7 位邀请码（字符集剔除 0/O/1/I 等易混字符）+ 三重防刷：只能用一次、不能用自己的码、被邀请人储值须 ≥ 1 元 | `cloudfunctions/exchangeInviteCode`、`generateInviteCode` |
| 6 | "充得多送得多，要让用户算得明白" | 充值档位与赠送比例配置化（50→8%、100→9%…1000→18%），写在 `rechargeOptions` 常量里，改价不动逻辑 | `me/recharge/recharge.js` |
| 7 | "消费越多积分越多，但别把店送破产" | 积分倍率随客单价阶梯上升（基础 6 倍，每满 100 元 +1 倍，**封顶 20 倍**），单笔积分**上限 10000** | `pages/checkout` `calculatePoints()` |
| 8 | "老板每天早上要看昨天卖了多少钱" | 云函数里用聚合管道 `match → group → sum` 直接算，不把数据拉到前端算；按 `Asia/Shanghai` 时区切日 | `cloudfunctions/statistics`、`trend-statistics` |
| 9 | "店里的商品有大小份、加料，价格不一样" | 商品 `specs` 二维结构：规格组（如"份量"）→ 规格值（如"大份 +2 元"），购物车以 `selectedSpecs` 快照随订单落库，**历史订单不受后续改价影响** | `admin/product`、`pages/product-detail` |
| 10 | "骑手只该看到自己要送的，别看到营业额" | `admin` 集合做角色区分（`admin` / `rider`），骑手端独立分包，登录云函数按角色拦截 | `cloudfunctions/adminLogin`、`admin/rider` |

---

## 功能矩阵

### 用户端（主包 8 页 + 个人中心分包 4 页）

| 模块 | 能力 | 实现要点 |
| --- | --- | --- |
| 首页 | 轮播图、公告、自提/外卖入口、优惠券领取 | 轮播与券列表本地缓存 12h，进入即渲染 |
| 点餐 | 左侧分类 + 右侧商品、规格选择、购物车、加购动画 | 分类数据缓存 14 天，商品变更后置脏标记刷新 |
| 搜索 | 商品名 / 描述模糊搜索、分页加载 | `db.RegExp` + `skip/limit` 分页 |
| 商品详情 | 多规格/加料选择、价格实时计算 | 规格价格增量在客户端合并 |
| 结算 | 配送时间窗、外卖/自提、备注、优惠券抵扣、余额/微信支付 | 双按钮互斥 + `isSubmitting` 防重复提交 |
| 订单 | 待支付 / 待配送 / 配送中 / 已完成 四态 | 分状态查询 + 分 Tab 缓存 + 缓存过期策略 |
| 我的 | 头像、昵称、余额、积分、优惠券、宿舍地址、微信群号 | 昵称/地址/群号本地持久化，弱网可用 |
| 充值 | 6 档充值、赠送积分、充值记录 | 充值与余额流水同事务写入 |
| 积分商城 | 积分商品展示、兑换弹窗与规则说明、库存状态 | 商品按 `points` 定价，`stock` 为 0 时置灰 |
| 邀请 | 邀请码生成/展示/兑换、邀请人数 | 邀请码可读性设计 + 防刷校验 |

### 商家端（分包 12 页）

| 模块 | 能力 |
| --- | --- |
| 订单中心 | 待配送 / 配送中 / 已完成看板，一键开始配送、一键完成、订单详情、增量刷新 |
| 商品管理 | 新增/编辑/上下架/删除，商品图上传到云存储，规格与加料编辑 |
| 分类管理 | 增删改，级联删除分类下商品并同步清理云存储图片（单事务） |
| 轮播图 | 增删改查、排序、图片随记录删除 |
| 优惠券 | 券模板创建、库存/有效期/门槛配置、启停 |
| 积分商品 | 积分商城商品配置、库存管理 |
| 数据统计 | 今日/本月营业额、订单量、待配送/配送中数量、近 30 天趋势 |
| 骑手端 | 独立登录入口，仅可见配送相关订单 |

---

## 界面预览

> 下列图片是占位图，仓库使用说明见 [`docs/screenshots/README.md`](docs/screenshots/README.md)。替换为真机截图时保持文件名不变即可。

| 首页 | 点餐 |
| --- | --- |
| ![首页](docs/screenshots/01-home.png) | ![点餐](docs/screenshots/02-category.png) |
| **结算** | **商家端订单看板** |
| ![结算](docs/screenshots/04-checkout.png) | ![商家端订单](docs/screenshots/06-admin-orders.png) |

---

## 技术架构

```mermaid
flowchart TB
    subgraph MP["微信小程序端 · 24 页"]
        U["用户端主包<br/>首页 / 点餐 / 搜索 / 结算 / 订单 / 我的"]
        A["商家端分包 admin/*<br/>订单看板 / 商品 / 分类 / 券 / 积分 / 统计"]
        R["骑手端 admin/rider<br/>仅配送视图"]
    end

    subgraph CF["微信云开发 · 无服务器"]
        FN["30 个云函数<br/>鉴权 · 下单 · 支付 · 券 · 统计 · 定时任务"]
        DB[("云数据库<br/>13 个集合")]
        CS[("云存储<br/>商品图 / 头像 / 轮播图")]
        TIMER["定时触发器<br/>每月归档清理"]
    end

    U -->|"callFunction（写 / 敏感读）"| FN
    A -->|"callFunction"| FN
    R -->|"callFunction"| FN
    U -->|"直接读（只读集合 + 缓存优先）"| DB
    FN -->|"事务 / 聚合 / 批量"| DB
    FN -->|"上传 / 删除"| CS
    TIMER --> FN
```

**分层职责**

- **表现层**：原生小程序 + Vant Weapp，页面只负责渲染与交互，业务计算集中在 `utils`/页面方法里；
- **接入层**：敏感操作一律走云函数（拿 `OPENID`、写库、扣钱、发券），非敏感只读走客户端直连以省一次函数调用；
- **数据层**：云数据库承担存储 + 事务 + 聚合，云存储承担非结构化文件；
- **运维层**：定时触发器做归档清理，`createIndex` 云函数做索引初始化。

**为什么这么选**

| 选择 | 理由 | 代价 |
| --- | --- | --- |
| 微信云开发而非自建 Node 服务 | 免运维、免域名备案、免鉴权（`getWXContext()` 直接拿 `OPENID`）、按量计费 | 强绑定微信生态，冷启动与配额受限 |
| 云函数而非全部客户端直连 | 扣款、发券、改状态必须可信执行；客户端只读降低攻击面 | 多一次网络往返（约 100–300ms），用缓存与批量调用抵消 |
| 原生小程序而非 Taro/uni-app | 主包体积可控、无框架运行时开销、云开发 API 原生支持 | 不能复用到 H5/App |

---

## 核心设计

### 1. 订单状态机与冷热分表

订单只有四个状态，但**存储位置**随状态变化——这是本项目最关键的一个设计。

```mermaid
stateDiagram-v2
    state "待支付 status=null" as PENDING
    state "待配送 status=false" as PAID
    state "配送中 status=true" as DELIVERING
    state "已完成 status='completed'" as DONE

    [*] --> PENDING: createOrder 落库
    PENDING --> PAID: 支付成功（余额事务 / 微信支付回调）
    PENDING --> [*]: 取消订单 cancel_order
    PAID --> DELIVERING: 骑手开始配送
    DELIVERING --> DONE: 送达确认
    DONE --> ARCHIVE: 迁入 orders_completed（热表删除）
    ARCHIVE --> [*]: 定时任务按月份窗口分批清理
```

- 用 `null / false / true / 'completed'` 四值表达状态，而不是 0/1/2/3：因为历史数据里 `status` 缺省即 `null`，能与"未支付"天然对齐，迁移成本最低；
- **读放大**被两个手段消掉：看板只查热表 `orders`（数据量恒定在"在途订单"量级），统计只查归档表 `orders_completed` 并按时间聚合；
- 归档是一个**整体文档搬迁**（`add` 到归档表 → `remove` 热表），订单快照完整保留，后续对账不会因为商品改价而失真。

### 2. 余额支付：事务 + 流水，可对账

```mermaid
sequenceDiagram
    participant U as 用户
    participant P as 结算页
    participant F as 云函数 deductBalance
    participant DB as 云数据库

    U->>P: 点击「余额支付」
    P->>P: 校验地址/时间/券 + 余额充足性
    P->>F: createOrder（先落单，status=null）
    F->>DB: orders.add()
    P->>F: deductBalance(orderId, amount)
    F->>DB: startTransaction()
    F->>DB: 查用户余额 → 校验
    F->>DB: users.balance -= amount
    F->>DB: balance_records.add(流水)
    F->>DB: commit()
    F-->>P: newBalance
    P->>F: updateStatus(orderId) → status=false
    P->>F: updateCouponStatus（核销券）
    P-->>U: 支付成功 + 积分到账
```

要点：
- 扣款与流水**必须同事务**，否则会出现"钱扣了没记录"；
- 订单先落库再扣款：即使扣款失败，也留下一条 `status=null` 的可追溯订单，由用户侧「取消订单」或超时任务清理；
- 页面用 `isBalancePayLoading` / `isWechatPayLoading` 双标志位互斥，避免用户连点造成重复扣款。

### 3. 优惠券：库存、幂等与核销

- 模板表 `coupons` 与用户券表 `user_coupons` 分离：模板管库存和规则，用户券管归属和状态；
- 领券事务内做三件事：校验 `status=active`、`remainingQuantity>0`、该用户未领过 → 扣库存 → 写用户券；并发下靠事务隔离避免超发；
- 结算页做**二次校验**（金额门槛、有效期、抵扣不超过订单金额），核销时把 `orderId / usedTime / discountAmount` 一起写回，形成可追溯的核销链路；
- 用户券状态只有 `unused / used`，**"过期"是查询时算出来的**（`valid_to < today`），避免定时任务扫全表改状态。

### 4. 多规格商品与价格快照

```js
// goods.specs 结构（商家端可配）
specs: [
  { name: '份量', values: [{ value: '小份', price: 0 }, { value: '大份', price: 2 }] },
  { name: '加料', values: [{ value: '加蛋', price: 1.5 }] }
]
```

购物车里的每一项都会带上 `selectedSpecs` 快照，下单时**原样写入订单**。这样即使商家第二天改价，昨天订单的明细和金额依然可复原——这是"订单是法律凭证"这一业务常识在数据模型上的体现。

### 5. 三端共存的登录与权限

- `admin` 集合字段：`username / password(SHA256(password+salt)) / salt / role / status`；
- 商家端登录云函数只放行 `role=admin`，骑手端登录只放行 `role=admin | rider`，页面侧再用分包隔离，骑手看不到营业额与商品管理入口；
- 密码不存明文，每个账号独立随机盐；登录失败统一返回「账号或密码错误」，不区分账号是否存在；
- 骑手端登录后只渲染配送相关页面，管理端入口与营业额数据不下发到骑手角色。

---

## 性能优化

优化分四层，每一层都能对应到具体代码位置与可观测的收益。

### 1. 包体积：分包 + 按需注入

| 手段 | 做法 | 效果 |
| --- | --- | --- |
| 分包 | 商家端 12 页放 `admin/` 分包（192.5 KB），个人中心 4 页放 `me/` 分包（40.4 KB） | 主包只留用户下单主链路，构建后 ≈ **0.81 MB**，全包合计 1.04 MB，远低于 2 MB 限制 |
| 按需注入 | `app.json` 开启 `"lazyCodeLoading": "requiredComponents"` | 只注入当前页面用到的组件与代码，减少启动期 JS 解析 |
| 组件库 | 按需引入 Vant Weapp，构建产物不进仓库 | 避免 468 个组件的源码全部进入版本库与上传包 |

### 2. 首屏：分层缓存 + 缓存过期策略

不是"全部缓存"，而是**按数据的变化频率分别定 TTL**：

| 数据 | TTL | 存储位置 | 失效方式 |
| --- | --- | --- | --- |
| 轮播图 / 首页公告 | 12 小时 | `wx.setStorageSync` | 超时刷新；请求失败时**降级读旧缓存** |
| 分类 + 商品列表 | 14 天 | 本地缓存（含图片映射） | 商家改商品后置 `goodsDataChanged` 脏标记 |
| 订单列表（进行中） | 5 分钟 | 本地缓存（按 Tab 分开） | 切 Tab / 下拉刷新 |
| 订单列表（已完成） | 30 天 | 本地缓存 | 已完成订单不再变化，可长期缓存 |
| 商家看板（待配送） | 2 小时 | 本地缓存 | 手动刷新 / 状态变更 |
| 用户余额、积分 | 启动后延迟 2s 加载 | 全局 + 本地 | 支付、充值后回写 |

关键取舍：**余额和积分不阻塞首屏**。`app.js` 把非关键数据放到 `setTimeout(2000)` 之后再请求，首屏用本地缓存值先渲染，弱网下也不会白屏——这是"能用"与"秒开"之间的取舍，`ensureUserDataLoaded()` 保证真正需要用钱时数据一定是最新的。

### 3. 请求：增量同步 + 分页 + 字段投影

| 手段 | 做法 | 位置 |
| --- | --- | --- |
| 增量拉取 | 前端带 `lastUpdateTime`，云函数只返回 `updateTime > lastUpdateTime` 的订单，无变更时返回空数组 | `getDeliveringOrders`、`getCompletedOrders` |
| 分页 | `page / pageSize` 参数化，默认 20 条，搜索页 `skip/limit` | `getDeliveringOrders`、`pages/search` |
| 字段投影 | 只取需要的字段（`.field({ balance: true, points: true })`），减少传输与序列化 | `app.js`、`pages/search` |
| 聚合下推 | 销售额/订单量在云函数里 `group + sum` 算完再返回，不把明细拉到端上 | `statistics`、`trend-statistics` |
| 索引 | 为 `goods.category_id` 建索引，避免分类页全表扫描 | `createIndex` |

### 4. 存储：冷热分表 + 定时归档

- 热表 `orders` 只保留在途订单，数量恒定，查询与索引始终高效；
- 归档表 `orders_completed` 用「月份窗口」清理：定时触发器每月 1 日 03:00 执行，**每批 100 条**循环删除，避免一次性删除过多记录导致云函数超时；
- 统计只扫归档表，与在线业务完全隔离，大促期间互不影响。

### 可量化指标（当前仓库实测）

> 以下数据由 `npm run stats` 实时生成，可复现。

| 指标 | 数值 |
| --- | --- |
| 主包体积（业务源码，不含 Vant 构建产物） | 0.31 MB |
| 主包体积（含 Vant 构建产物） | 0.81 MB |
| 商家端分包 | 192.5 KB |
| 个人中心分包 | 40.4 KB |
| 全包合计（主包 + 两个分包） | 1.04 MB |
| 图标资源 | 30 个 / 94.1 KB |
| 云函数平均代码量 | 85 行 |

### 如何验证优化效果

1. 微信开发者工具 → **代码依赖分析**：查看主包/分包体积占比；
2. 工具栏 → **体验评分**：查看"启动性能""渲染性能"分项；
3. **Trace 面板**：录制冷启动，对比开启/关闭 `lazyCodeLoading` 的脚本注入耗时；
4. 真机弱网（3G 模拟）下重复进入首页，观察是否命中本地缓存、有无白屏。

---

## 数据模型

13 个集合，按领域分为四组：

| 分组 | 集合 | 说明 |
| --- | --- | --- |
| 交易 | `orders` | 进行中订单（热表），含 `order_id / items / totalAmount / address / deliveryTime / status` |
| 交易 | `orders_completed` | 已完成订单归档（冷表），按 `completeTime` 保留并定时清理 |
| 交易 | `recharge_orders` | 充值订单 |
| 交易 | `balance_records` | 余额流水（充值 / 消费），用于对账 |
| 商品 | `goods` | 商品，`category_id / price / specs / status / image` |
| 商品 | `category` | 分类 |
| 商品 | `banners` | 轮播图（含排序字段） |
| 营销 | `coupons` | 券模板（库存、门槛、有效期） |
| 营销 | `user_coupons` | 用户券（归属、状态、核销信息） |
| 营销 | `points` | 积分商城商品 |
| 用户 | `users` | 用户（余额、积分、邀请码、地址、群号） |
| 用户 | `admin` | 商家/骑手账号（角色、盐、哈希密码） |
| 用户 | `system_logs` | 预留：审计日志（当前以云函数日志代替） |

```mermaid
erDiagram
    users ||--o{ orders : "下单"
    users ||--o{ user_coupons : "领取"
    coupons ||--o{ user_coupons : "发放"
    category ||--o{ goods : "归类"
    orders ||--|| orders_completed : "完成后归档"
    users ||--o{ balance_records : "资金流水"
    users ||--o{ recharge_orders : "充值"
    points ||--o{ users : "积分兑换"
```

完整的字段说明、索引建议与权限配置见 [`docs/data-model.md`](docs/data-model.md)。

---

## 快速开始

### 1. 准备

- 微信开发者工具（稳定版）
- 一个已开通**云开发**的小程序账号（AppID）
- Node.js 18+（仅用于构建 Vant 组件与运行工程脚本）

### 2. 导入项目

```bash
git clone <your-repo-url> ykf && cd ykf
```

1. 微信开发者工具 → 导入项目，目录选仓库根目录；
2. AppID 填自己的（仓库中为 `touristappid` 占位）；
3. 顶部菜单「云开发」→ 开通环境，记下环境 ID；
4. 把环境 ID 填进 `miniprogram/config/index.js` 的 `ENV_ID`（留空则使用工具当前选中的环境）。

### 3. 构建依赖

```bash
cd miniprogram && npm install
```

回到开发者工具：**工具 → 构建 npm**（`miniprogram_npm/` 按规范不入库）。

### 4. 初始化云数据库

按 [`docs/setup.md`](docs/setup.md) 创建 13 个集合，并设置集合权限：

- `goods` / `category` / `banners` / `coupons` / `points`：**所有用户可读，仅管理端可写**
- `orders` / `orders_completed` / `users` / `user_coupons` / `balance_records` / `recharge_orders`：**仅创建者可读，所有写操作走云函数**
- `admin`：**仅管理端可读**

然后执行一次 `createIndex` 云函数建立 `goods.category_id` 索引。

### 5. 部署云函数

在开发者工具中右键 `cloudfunctions` 下每个目录 → **上传并部署（云端安装依赖）**；其中 `clearCompletedOrders` 需要上传 `config.json` 以启用定时触发器。

### 6. 造初始数据

最少需要：1 个分类 + 1 个商品 + 1 条轮播图 + 1 个 `admin` 账号（密码需按 `SHA256(明文 + salt)` 生成）。详见 [`docs/setup.md`](docs/setup.md)。

---

## 目录结构

```text
ykf/
├── miniprogram/                 # 小程序端
│   ├── pages/                   # 用户端主包（8 页）
│   │   ├── home/                #   首页：轮播、公告、入口
│   │   ├── categories/          #   点餐：分类 + 商品 + 购物车
│   │   ├── product-detail/      #   商品详情与规格选择
│   │   ├── search/              #   搜索（分页）
│   │   ├── checkout/            #   结算：时间窗、券、余额/微信支付
│   │   ├── order/               #   订单四态
│   │   ├── coupon/              #   我的优惠券
│   │   └── profile/             #   我的
│   ├── admin/                   # 商家端分包（12 页）
│   │   ├── orders/              #   订单看板（待配送/配送中/已完成）
│   │   ├── goods|product/       #   商品列表与编辑
│   │   ├── category/            #   分类管理
│   │   ├── banners/             #   轮播图管理
│   │   ├── coupon/ points/      #   营销配置
│   │   ├── statistics/          #   经营看板
│   │   ├── rider/ login/        #   骑手端与商家登录
│   │   └── home/ search/        #   商家端首页与搜索
│   ├── me/                      # 个人中心分包（4 页）：充值 / 积分 / 邀请 / 关于
│   ├── config/                  # 云环境与业务参数（价格、倍率、营业时间）
│   ├── images/                  # 本地图标（30 个，94 KB）
│   ├── app.js                   # 应用入口：云初始化、全局状态、延迟加载
│   └── app.json                 # 页面注册、分包、tabBar、按需注入
├── cloudfunctions/              # 30 个云函数（见 docs/cloud-functions.md）
├── docs/                        # 架构 / 数据模型 / 业务流程 / 性能 / 部署
├── scripts/                     # 工程脚本：仓库统计、凭证扫描
├── project.config.json          # 开发者工具配置（AppID 为占位）
└── README.md
```

---

## 工程实现说明

- 三端共用一套云函数与数据模型，用户端只加载主包，商家端与个人中心按需下载；
- 所有涉及资金、库存、订单状态的写操作都在云函数内完成，客户端只读展示类数据；
- 微信支付链路已按「下单 → 拉起支付 → 回调置状态 → 发积分 → 核销券」的顺序预留，填入商户号即可启用。

> 接入真实支付前，请先在小程序后台完成商户号绑定与支付目录配置，具体步骤见 [部署指南](docs/setup.md)。

---

## 文档索引

| 文档 | 内容 |
| --- | --- |
| [架构设计](docs/architecture.md) | 分层、运行时、云函数职责划分、调用链 |
| [数据模型](docs/data-model.md) | 13 个集合的字段、索引、权限、归档规则 |
| [业务流程](docs/business-flows.md) | 下单/支付/配送/发券/邀请的时序与状态机 |
| [性能优化](docs/performance.md) | 四层优化详解与度量方法 |
| [云函数 API](docs/cloud-functions.md) | 30 个函数的入参/出参/调用方 |
| [部署指南](docs/setup.md) | 环境、集合权限、索引、触发器、初始数据 |
| [后续规划](docs/roadmap.md) | 随业务规模演进的功能方向 |
| [架构决策记录](docs/adr/) | 为什么这么设计（订单分表、缓存策略、余额事务） |
| [截图说明](docs/screenshots/README.md) | 截图清单与替换方式 |

---

## License

[MIT](LICENSE) © 2025
