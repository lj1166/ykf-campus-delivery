// 云函数入口文件
const cloud = require('wx-server-sdk')

// 确保初始化环境
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV // 获取当前环境的环境ID
})

const db = cloud.database()
const _ = db.command

// 云函数入口函数
exports.main = async (event, context) => {
  try {
    // 获取前端传递的参数
    const { 
      lastUpdateTime = 0,  // 上次更新时间，用于增量更新
      page = 1,            // 页码
      pageSize = 20        // 每页数量
    } = event
    
    console.log('查询配送中订单参数:', {
      lastUpdateTime: new Date(lastUpdateTime).toLocaleString(),
      page,
      pageSize
    })
    
    // 计算分页参数
    const skip = (page - 1) * pageSize
    
    // 获取订单集合引用
    const collection = db.collection('orders')
    
    // 构建查询条件 - 只获取配送中订单
    let query = {
      status: true
    }
    
    // 如果是增量更新，添加更新时间条件
    if (lastUpdateTime > 0) {
      // 增量更新：获取上次更新后有变动的订单
      const timeQuery = _.or([
        { createTime: _.gt(lastUpdateTime) },
        { updateTime: _.gt(lastUpdateTime) }
      ])
      
      // 合并时间查询条件和状态查询条件
      query = _.and([query, timeQuery])
      
      console.log('执行增量更新查询')
    } else {
      console.log('执行全量查询')
    }

    // 获取符合条件的订单总数
    let total
    try {
      const countResult = await collection.where(query).count()
      total = countResult.total
      console.log('符合条件的配送中订单总数:', total)
    } catch (countError) {
      console.error('获取配送中订单总数失败:', countError)
      throw new Error('获取配送中订单总数失败')
    }

    // 如果没有符合条件的订单，直接返回空数组
    if (total === 0) {
      return {
        success: true,
        data: [],
        total: 0,
        message: lastUpdateTime > 0 ? '没有新的配送中订单数据' : '暂无配送中订单数据',
        lastUpdateTime: Date.now()
      }
    }

    // 查询订单数据，使用分页
    try {
      // 执行查询，按配送时间降序排序（最近配送的排在前面）
      const result = await collection
        .where(query)
        .orderBy('deliveryTime', 'desc')
        .skip(skip)
        .limit(pageSize)
        .get()
      
      const orders = result.data
      console.log('成功获取配送中订单数据，数量:', orders.length)

      // 为每个订单添加更新时间字段（如果没有）
      const now = Date.now()
      const processedOrders = orders.map(order => {
        if (!order.updateTime) {
          order.updateTime = order.createTime || now
        }
        return order
      })

      return {
        success: true,
        data: processedOrders,
        total,
        page,
        pageSize,
        hasMore: skip + processedOrders.length < total,
        lastUpdateTime: now
      }
    } catch (queryError) {
      console.error('查询配送中订单数据失败:', queryError)
      throw new Error('查询配送中订单数据失败')
    }

  } catch (error) {
    // 详细的错误信息
    const errorDetail = {
      message: error.message || '未知错误',
      stack: error.stack,
      name: error.name
    }
    console.error('云函数执行失败:', errorDetail)
    
    return {
      success: false,
      message: error.message || '获取配送中订单失败',
      error: errorDetail
    }
  }
} 