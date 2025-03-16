const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command
const $ = db.command.aggregate

exports.main = async (event, context) => {
  try {
    // 获取30天前的时间戳
    const today = new Date()
    const thirtyDaysAgo = new Date(today)
    thirtyDaysAgo.setDate(today.getDate() - 30)
    thirtyDaysAgo.setHours(0, 0, 0, 0)
    const thirtyDaysAgoTimestamp = thirtyDaysAgo.getTime()
    
    // 获取每日订单统计数据
    const dailyStats = await db.collection('orders_completed')
      .aggregate()
      .match({
        updateTime: _.gte(thirtyDaysAgoTimestamp)
      })
      .addFields({
        dateStr: $.dateToString({
          date: $.dateFromString({
            dateString: '$updateTime',
            timezone: 'Asia/Shanghai'
          }),
          format: '%Y-%m-%d'
        })
      })
      .group({
        _id: '$dateStr',
        orderCount: $.sum(1),
        totalAmount: $.sum('$totalAmount')
      })
      .sort({
        _id: 1
      })
      .end()

    return {
      success: true,
      data: {
        dailyStats: dailyStats.list.map(item => ({
          date: item._id,
          orderCount: item.orderCount,
          totalAmount: item.totalAmount
        }))
      }
    }
  } catch (error) {
    return {
      success: false,
      error: error.message
    }
  }
}