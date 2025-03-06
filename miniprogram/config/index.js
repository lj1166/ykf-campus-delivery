/**
 * 云开发环境配置
 *
 * ENV_ID 留空时，小程序会使用微信开发者工具中「当前选中的云环境」。
 * 部署到自己的账号时，请把下面的空字符串替换成你的云环境 ID（例如 "prod-1a2b3c"），
 * 或者保持留空并在开发者工具左上角切换环境。
 */
const ENV_ID = ''

module.exports = {
  ENV_ID,
  // 业务参数：集中放置，避免价格/倍率散落在页面里
  business: {
    // 营业时间（小时），配合下单页的时间选择器
    openHour: 8,
    closeHour: 22,
    // 积分倍率：基础 6 倍，每满 100 元 +1 倍，上限 20 倍
    pointsBaseMultiplier: 6,
    pointsMaxMultiplier: 20,
    pointsPer100Yuan: 1,
    // 单笔订单最高可得积分
    pointsOrderCap: 10000
  }
}
