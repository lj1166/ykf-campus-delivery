// 云函数入口文件
const cloud = require('wx-server-sdk')

// 确保初始化环境
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV // 获取当前环境的环境ID
})

const db = cloud.database()
const _ = db.command

// 格式化时间函数
function formatDateTime(timestamp) {
  if (!timestamp) return '';
  
  try {
    const date = new Date(timestamp);
    if (isNaN(date.getTime())) {
      console.error('无效的时间戳:', timestamp);
      return '';
    }
    return date.getTime(); // 直接返回时间戳
  } catch (error) {
    console.error('时间格式化错误:', error);
    return '';
  }
}

// 云函数入口函数
exports.main = async (event, context) => {
  try {
    // 获取订单集合的引用
    const ordersCollection = db.collection('orders')
    const ordersCompletedCollection = db.collection('orders_completed')
    
    // 获取前端传递的参数
    const { 
      startTime = 0,       // 开始时间
      endTime = Date.now(), // 结束时间
      status               // 订单状态（布尔值：false为待配送，true为配送中，'completed'为已完成）
    } = event
    
    console.log('接收到的参数:', {
      startTime: startTime ? new Date(startTime).toLocaleString() : 'N/A',
      endTime: endTime ? new Date(endTime).toLocaleString() : 'N/A',
      status
    })
    
    // 构建查询条件
    let query = {}
    
    // 设置订单状态查询条件
    if (status === false) {
      // 待配送订单：status为false
      query.status = false
      // 添加时间范围条件
      if (startTime > 0) {
        query.deliveryTime = _.gte(startTime)
      }
      if (endTime > 0) {
        if (query.deliveryTime) {
          query.deliveryTime = _.and(query.deliveryTime, _.lte(endTime))
        } else {
          query.deliveryTime = _.lte(endTime)
        }
      }
    } else if (status === true) {
      // 配送中订单：status为true
      query.status = true
      // 配送中订单不需要时间范围限制
    } else if (status === 'completed') {
      // 已完成订单：从orders_completed集合查询
      // 添加时间范围条件（使用updateTime字段）
      if (startTime > 0 || endTime > 0) {
        query.updateTime = {}
        if (startTime > 0) {
          query.updateTime = _.gte(startTime)
        }
        if (endTime > 0) {
          if (startTime > 0) {
            query.updateTime = _.and(_.gte(startTime), _.lte(endTime))
          } else {
            query.updateTime = _.lte(endTime)
          }
        }
      }
    }
    
    console.log('查询条件:', query)
    
    // 查询订单数据
    try {
      let result;
      if (status === 'completed') {
        // 已完成订单从orders_completed集合查询
        result = await ordersCompletedCollection
          .where(query)
          .orderBy('updateTime', 'desc')
          .get()
      } else {
        // 待配送和配送中订单从orders集合查询
        result = await ordersCollection
          .where(query)
          .orderBy('deliveryTime', 'asc')
          .get()
      }
      
      // 处理订单数据，添加格式化的时间
      const processedData = result.data.map(order => {
        // 记录原始时间值和备注
        console.log('订单ID:', order._id);
        console.log('原始创建时间:', order.createTime);
        console.log('原始配送时间:', order.deliveryTime);
        console.log('订单备注:', order.remark || '无备注');
        
        const processed = {
          ...order,
          createTime: formatDateTime(order.createTime),
          deliveryTime: formatDateTime(order.deliveryTime),
          remark: order.remark || '' // 确保remark字段存在
        };
        
        // 记录格式化后的时间
        console.log('处理后的创建时间:', processed.createTime);
        console.log('处理后的配送时间:', processed.deliveryTime);
        
        return processed;
      });
      
      console.log('查询结果数量:', processedData.length)
      
      return {
        success: true,
        data: processedData
      }
    } catch (queryError) {
      console.error('查询订单数据失败:', queryError)
      throw new Error('查询订单数据失败')
    }

  } catch (error) {
    console.error('云函数执行失败:', error)
    return {
      success: false,
      message: error.message || '获取订单失败'
    }
  }
} 