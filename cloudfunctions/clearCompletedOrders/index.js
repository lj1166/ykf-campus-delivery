// 云函数 - clearCompletedOrders
// 功能：定时清理14天前的已完成订单记录
const cloud = require('wx-server-sdk')

// 初始化云环境
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV // 使用当前云环境
})
const db = cloud.database()
const _ = db.command

// 分批删除数据，避免一次性删除过多记录导致超时
async function batchDelete(cutoffTime, batchSize = 100) {
  let totalDeleted = 0
  let hasMore = true
  
  console.log(`开始清理 ${new Date(cutoffTime).toLocaleString()} 之前的已完成订单`)
  
  while (hasMore) {
    try {
      // 查询需要删除的记录
      const queryResult = await db.collection('orders_completed')
        .where({
          completeTime: _.and([
            _.gte(lastMonth.getTime()),
            _.lte(cutoffTime)
          ])
        })
        .limit(batchSize)
        .get()
      
      const records = queryResult.data
      
      if (records.length === 0) {
        hasMore = false
        console.log('没有更多需要清理的记录')
        break
      }
      
      // 提取记录ID
      const ids = records.map(record => record._id)
      
      // 删除这批记录
      const deleteResult = await db.collection('orders_completed')
        .where({
          _id: _.in(ids)
        })
        .remove()
      
      // 更新删除计数
      totalDeleted += deleteResult.deleted || 0
      console.log(`成功删除 ${deleteResult.deleted} 条记录，当前总计: ${totalDeleted}`)
      
      // 如果本批次删除数量小于批次大小，说明没有更多数据了
      if (records.length < batchSize) {
        hasMore = false
      }
    } catch (error) {
      console.error('批量删除过程中出错:', error)
      // 发生错误时终止循环，但返回已删除的数量
      hasMore = false
    }
  }
  
  return totalDeleted
}

// 云函数入口函数
exports.main = async (event, context) => {
  try {
    // 获取当前时间
    const now = new Date()
    // 计算上个月的起始和结束时间
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999)
    
    // 记录开始时间
    const startTime = Date.now()
    console.log(`开始执行清理任务，清理${lastMonth.getFullYear()}年${lastMonth.getMonth() + 1}月的订单`)
    
    // 执行分批删除
    const deletedCount = await batchDelete(lastMonthEnd.getTime())
    
    // 计算执行时间
    const executionTime = Date.now() - startTime
    
    // 记录清理结果到日志（不使用system_logs集合）
    console.log(`清理任务完成，共删除 ${deletedCount} 条记录，耗时 ${executionTime}ms`)
    
    return {
      success: true,
      deletedCount: deletedCount,
      executionTime: executionTime,
      message: `成功清理了 ${deletedCount} 条${lastMonth.getFullYear()}年${lastMonth.getMonth() + 1}月的已完成订单记录`
    }
  } catch (error) {
    console.error('清理已完成订单失败:', error)
    
    return {
      success: false,
      error: error.message
    }
  }
}