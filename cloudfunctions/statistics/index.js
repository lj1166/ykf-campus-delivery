const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command
const $ = db.command.aggregate

exports.main = async (event, context) => {
  try {
    // 获取当前时区的今日开始时间戳
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const todayTimestamp = today.getTime()
    
    // 获取当前时区的本月开始时间戳
    const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1)
    firstDayOfMonth.setHours(0, 0, 0, 0)
    const firstDayOfMonthTimestamp = firstDayOfMonth.getTime()
    
    // 获取今日销售额
    const todaySales = await db.collection('orders_completed')
      .aggregate()
      .match({
        updateTime: _.gte(todayTimestamp)
      })
      .group({
        _id: null,
        total: $.sum('$totalAmount')
      })
      .end()
    
    // 获取本月销售额
    const monthSales = await db.collection('orders_completed')
      .aggregate()
      .match({
        updateTime: _.gte(firstDayOfMonthTimestamp)
      })
      .group({
        _id: null,
        total: $.sum('$totalAmount')
      })
      .end()
    
    // 获取今日订单数
    const todayOrders = await db.collection('orders_completed')
      .where({
        updateTime: _.gte(todayTimestamp)
      })
      .count()
    
    // 获取本月订单数
    const monthOrders = await db.collection('orders_completed')
      .where({
        updateTime: _.gte(firstDayOfMonthTimestamp)
      })
      .count()
    
    // 获取今日待配送订单数
    const todayPendingOrders = await db.collection('orders')
      .where({
        status: false
      })
      .count()

    // 获取今日配送中订单数
    const todayDeliveringOrders = await db.collection('orders')
      .where({
        status: true
      })
      .count()

    return {
      success: true,
      data: {
        salesData: {
          today: todaySales.list[0]?.total || 0,
          month: monthSales.list[0]?.total || 0
        },
        orderData: {
          today: todayOrders.total,
          month: monthOrders.total,
          todayPending: todayPendingOrders.total,
          todayDelivering: todayDeliveringOrders.total
        }
      }
    }
  } catch (error) {
    return {
      success: false,
      error: error.message
    }
  }
}