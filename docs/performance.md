# 性能优化

小程序的性能瓶颈和 Web 不太一样：**主包体积决定冷启动，`setData` 决定渲染流畅度，网络往返决定可感知等待**。本文按这三条主线，加上数据层的存储优化，说明本项目做了什么、为什么这么做、怎么验证。

---

## 1. 包体积：决定冷启动的第一因素

### 1.1 分包

`app.json` 中把非主链路页面拆成两个分包：

```json
"subpackages": [
  { "root": "admin", "pages": ["login/login", "orders/orders", "..."] },
  { "root": "me",    "pages": ["recharge/recharge", "..."] }
]
```

| 包 | 内容 | 体积 |
| --- | --- | --- |
| 主包 | 首页、点餐、搜索、商品详情、结算、订单、我的、优惠券 + `app.*` + 图标 | 源码 0.31 MB；含 Vant 构建产物 ≈ 0.81 MB |
| `admin` 分包 | 商家端 12 页 | 192.5 KB |
| `me` 分包 | 个人中心 4 页 | 40.4 KB |

收益：用户（占绝大多数流量）永远不会下载商家端的 192.5 KB，冷启动只需要解析主包。

### 1.2 按需注入

```json
"lazyCodeLoading": "requiredComponents"
```

只注入当前页面用到的自定义组件与页面 JS。配合 Vant 的按需引入（`usingComponents` 中只声明用到的 3 个组件），避免了"启动即加载全部组件"的开销。

### 1.3 资源治理

- 版本库不提交 `miniprogram_npm/`（468 个文件、约 0.5 MB 构建产物），改由"构建 npm"生成；
- 本地图标仅保留 30 个（94.1 KB），商品图与轮播图走云存储 `fileID`，由 CDN 分发并支持按尺寸裁剪；
- 删除商品/分类时同步 `cloud.deleteFile`，防止云存储无限增长导致出流量费用上升。

---

## 2. 首屏可感知速度：缓存分层

原则：**按数据变化频率定 TTL，而不是一刀切**。

| 数据 | TTL | 关键代码 | 设计意图 |
| --- | --- | --- | --- |
| 轮播图 / 公告 | 12 h | `home.js` `cacheExpiration.banners` | 运营数据，一天改几次，允许滞后 |
| 分类 + 商品 | 14 天 | `categories.js` `dataCacheExpiration` | 几乎不变；商家改商品时置脏标记 |
| 订单（进行中） | 5 min | `order.js` `cacheExpiration` | 状态会变，不能久缓存 |
| 订单（已完成） | 30 天 | `order.js` `completedOrdersCacheExpiration` | 终态数据，永不再变 |
| 商家看板（待配送） | 2 h | `admin/orders` `pendingOrdersCacheExpiration` | 高峰期频繁刷新，低峰期少打扰 |
| 商家看板（已完成） | 15 天 | `admin/orders` `completedOrdersCacheExpiration` | 只用于回看 |

### 2.1 缓存不是"有就用"

三个细节决定了缓存策略是否可靠：

1. **过期即失效**：缓存内容带 `timestamp`，读取时先比对 TTL；
2. **失败降级**：轮播图请求失败时，即便缓存已过期也先渲染旧数据，保证页面不空；
3. **主动置脏**：商家端修改商品后写 `goodsDataChanged = true`，用户端下次进入分类页时强制刷新，解决"改了价格用户还看到旧价"的问题。

```js
// categories.js 缓存命中
const cache = JSON.parse(wx.getStorageSync('categories_cache') || 'null')
const fresh = cache && Date.now() - cache.timestamp < this.data.dataCacheExpiration
if (fresh && !app.globalData.goodsDataChanged) {
  this.setData({ categories: cache.categories, goodsList: cache.goodsList })
  return                      // 命中缓存：0 次网络请求
}
```

### 2.2 关键数据与展示数据分离

`app.js` 把用户余额/积分从启动链路里摘出来：

```js
onLaunch() {
  // 1. 先用本地缓存渲染（0 请求）
  // 2. 非关键数据延迟 2s 加载
  this.delayLoadUserData()
}

ensureUserDataLoaded() {
  return this.globalData.isBalanceLoaded
    ? Promise.resolve(this.globalData.userInfo)
    : this.getBalanceAndPoints()   // 真正要用钱时才强制拉取最新值
}
```

这样弱网下首屏不会白屏，而结算页仍能拿到准确余额。

---

## 3. 渲染：控制 `setData` 的数据量与频率

`setData` 是跨线程通信，数据越大、调用越频繁，掉帧越明显。

| 手段 | 位置 | 说明 |
| --- | --- | --- |
| 路径级更新 | `order.js` `['orderCache.' + tab]: newOrders` | 只更新目标 Tab 的数据，不重设整个对象树 |
| 按 Tab 分开缓存 | `order.js` `orderCache` | 切 Tab 时直接用内存数据渲染，不重新请求 |
| 列表 `wx:key` | 订单列表用 `_id \| order_id` 复合键 | 减少节点复用错乱与无谓重排 |
| 图片错误兜底 | `binderror` 局部替换 | 单张图失败不影响整页 |
| 首帧占位 | 页面初始 `data` 给出占位值 | 首帧即有结构，避免布局跳动 |

---

## 4. 网络：减少往返次数与数据量

| 手段 | 做法 | 收益 |
| --- | --- | --- |
| 增量同步 | `getDeliveringOrders({ lastUpdateTime })` 只返回变更订单 | 高峰轮询时返回体从"全量列表"降到"0–几条" |
| 分页 | `page / pageSize`，默认 20 条 | 首屏数据量可控，避免大数组 `setData` |
| 字段投影 | `.field({ balance: true, points: true })` | 只传需要的字段，减少序列化与传输 |
| 聚合下推 | 统计在云函数内 `group + sum` | 不把明细拉到端上再算 |
| 只读直连 | 商品/分类/分类列表由客户端直读数据库 | 省掉一次云函数冷启动（约 100–300 ms） |
| 调用合并 | 商家看板一次拉取多状态订单 | 减少调用次数 |

---

## 5. 数据层：让查询量不随经营时间增长

| 手段 | 说明 |
| --- | --- |
| 冷热分表 | `orders` 只留在途订单，数量恒定；历史进 `orders_completed` |
| 定时归档 | 每月 1 日 03:00 分批（100/批）清理上月归档，避免单次删除超时 |
| 索引 | `goods.category_id` 建索引；订单类查询按 `status + updateTime`、`updateTime` 设计复合索引 |
| 事务范围最小化 | 事务内只做必要的读写，避免长事务锁竞争 |
| 查询字段收敛 | 订单列表查询只取展示必需字段，减少返回体 |

---

## 6. 可量化的现状

> 由 `npm run stats` 生成，可复现。

| 指标 | 数值 |
| --- | --- |
| 主包体积（业务源码） | 0.31 MB |
| 主包体积（含 Vant 构建产物） | 0.81 MB |
| 商家端分包 | 192.5 KB |
| 个人中心分包 | 40.4 KB |
| 全包合计 | 1.04 MB |
| 图标资源 | 30 个 / 94.1 KB |
| 前端代码量 | 约 17,900 行（js/wxml/wxss） |
| 云函数代码量 | 约 2,537 行 / 30 个 |
| 首页首屏网络请求（缓存命中时） | 0 次 |

---

## 7. 怎么验证这些优化真的有效

1. **体积**：开发者工具 → 详情 → 代码依赖分析，确认主包 < 2 MB、分包占比；
2. **启动**：`Trace` 面板录制冷启动，对比开启 / 关闭 `lazyCodeLoading` 的注入耗时；
3. **首屏**：Network 面板（真机调试）确认二次进入首页为 0 请求；
4. **渲染**：`Performance` 面板观察长任务与 `setData` 耗时，重点看订单列表滚动；
5. **弱网**：开发者工具网络限速 3G + 关闭缓存，重复进入关键页面，观察是否有白屏与空白列表；
6. **数据层**：在云开发控制台「数据库 → 索引」查看慢查询，结合 `orders` 记录数观察看板查询耗时是否随月份增长。

---

进一步阅读：[架构设计](architecture.md) · [数据模型](data-model.md)
