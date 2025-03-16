// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const db = cloud.database()
  
  try {
    const { 
      couponId,    // 优惠券ID (_id)
      orderId,     // 订单ID
      usedTime,    // 使用时间
      orderAmount, // 订单金额
      discountAmount // 优惠金额
    } = event

    // 参数验证
    if (!couponId || !orderId) {
      return {
        success: false,
        message: '缺少必要参数'
      }
    }

    // 更新优惠券状态
    const updateResult = await db.collection('user_coupons').doc(couponId).update({
      data: {
        status: 'used',  // 更新状态为已使用
        used_time: usedTime || Date.now(),  // 使用时间
        order_id: orderId,  // 关联订单
        order_amount: orderAmount,  // 订单金额
        discount_amount: discountAmount  // 优惠金额
      }
    })

    if (updateResult.stats.updated === 1) {
      return {
        success: true,
        message: '优惠券状态更新成功'
      }
    } else {
      return {
        success: false,
        message: '优惠券状态更新失败'
      }
    }

  } catch (error) {
    console.error('更新优惠券状态失败:', error)
    return {
      success: false,
      message: error.message || '更新优惠券状态更新失败'
    }
  }
} 