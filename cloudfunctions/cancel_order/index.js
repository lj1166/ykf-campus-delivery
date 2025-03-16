// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  try {
    // 先查询订单是否存在且状态正确
    const orderQuery = await db.collection('orders')
      .where({
        _id: event.orderId,
        openid: openid,
        status: null  // 确保是待支付状态
      })
      .get()

    if (!orderQuery.data || orderQuery.data.length === 0) {
      return {
        success: false,
        message: '订单不存在或无法取消'
      }
    }

    // 删除订单
    const result = await db.collection('orders')
      .where({
        _id: event.orderId,
        openid: openid,
        status: null
      })
      .remove()

    if (result.stats.removed === 1) {
      return {
        success: true,
        message: '订单已取消'
      }
    } else {
      return {
        success: false,
        message: '取消失败'
      }
    }
  } catch (error) {
    console.error('取消订单失败:', error)
    return {
      success: false,
      message: '取消订单失败',
      error: error
    }
  }
} 