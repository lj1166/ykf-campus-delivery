// 云函数入口文件
const cloud = require('wx-server-sdk')

// 确保初始化环境
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV // 获取当前环境的环境ID
})

const db = cloud.database()
const _ = db.command
const $ = db.command.aggregate

// 云函数入口函数
exports.main = async (event, context) => {
  try {
    // 获取已完成订单集合的引用
    const ordersCollection = db.collection('orders')
    
    // 获取前端传递的参数
    const { 
      startTime = 0,       // 开始时间
      endTime = Date.now(),// 结束时间
      lastUpdateTime = 0   // 上次更新时间，用于增量更新
    } = event
    
    console.log('查询订单参数:', {
      startTime: new Date(startTime).toLocaleString(),
      endTime: new Date(endTime).toLocaleString(),
      lastUpdateTime: new Date(lastUpdateTime).toLocaleString()
    })

    // 构建查询条件，只根据时间范围筛选
    let query = {}

    // 添加时间范围条件
    if (startTime > 0 && endTime > 0) {
      query = {
        updateTime: _.gte(startTime).lte(endTime)
      }
    }

    // 如果是增量更新，添加更新时间条件
    if (lastUpdateTime > 0) {
      query = _.and([
        query,
        {
          updateTime: _.gt(lastUpdateTime)
        }
      ])
    }

    console.log('查询条件:', JSON.stringify(query))

    // 获取符合条件的订单总数
    const countResult = await ordersCollection.where(query).count()
    const total = countResult.total
    console.log('符合条件的订单总数:', total)

    // 如果没有符合条件的订单，直接返回空数组
    if (total === 0) {
      return {
        success: true,
        data: [],
        total: 0,
        message: lastUpdateTime > 0 ? '没有新的订单数据' : '暂无订单数据',
        lastUpdateTime: Date.now()
      }
    }

    // 查询订单数据
    const result = await ordersCollection
      .where(query)
      .orderBy('updateTime', 'desc') // 按更新时间降序排序
      .get()
    
    const orders = result.data
    console.log('成功获取订单数据，数量:', orders.length)

    return {
      success: true,
      data: orders,
      total,
      hasMore: false,
      lastUpdateTime: Date.now()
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
      message: error.message || '获取订单失败',
      error: errorDetail
    }
  }
} 