// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

// 云函数入口函数
exports.main = async (event, context) => {
  const { orderId, status } = event
  
  if (!orderId || (typeof status !== 'boolean' && status !== 'completed')) {
    return {
      success: false,
      message: '参数错误'
    }
  }

  try {
    if (status === 'completed') {
      // 获取订单信息
      const orderRes = await db.collection('orders').doc(orderId).get();
      if (!orderRes.data) {
        return {
          success: false,
          message: '订单不存在'
        };
      }
      
      const order = orderRes.data;
      const now = new Date().getTime();
      
      // 添加完成时间
      order.completeTime = now;
      order.updateTime = now;
      
      // 将订单添加到已完成订单集合
      await db.collection('orders_completed').add({
        data: order
      });
      
      // 从订单集合中删除
      await db.collection('orders').doc(orderId).remove();
      
      return {
        success: true,
        message: '订单已完成'
      };
    } else {
      // 更新订单状态
      const now = new Date().getTime();
      const updateData = {
        status: status,
        updateTime: now
      };
      
      // 如果是开始配送，添加开始配送时间
      if (status === true) {
        updateData.startDeliveryTime = now;
      }
      
      await db.collection('orders').doc(orderId).update({
        data: updateData
      });
      
      return {
        success: true,
        message: status === true ? '订单开始配送' : '订单状态已更新'
      };
    }
  } catch (error) {
    console.error('更新订单状态失败:', error)
    return {
      success: false,
      message: '更新失败'
    }
  }
} 