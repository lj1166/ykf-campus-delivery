// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()

// 云函数入口函数
exports.main = async (event, context) => {
  const { orderId } = event
  const wxContext = cloud.getWXContext()

  try {
    // 更新订单状态
    const result = await db.collection('orders').doc(orderId).update({
      data: {
        status: false,  // false 表示待配送状态
        updateTime: Date.now()  // 更新时间戳
      }
    })

    console.log('订单状态更新成功:', result)

    return {
      success: true,
      message: '订单状态更新成功'
    }
  } catch (err) {
    console.error('更新订单状态失败:', err)
    return {
      success: false,
      message: '更新订单状态失败',
      error: err
    }
  }
} 