// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

// 云函数入口函数
exports.main = async (event, context) => {
  const { goodsId, status } = event
  const wxContext = cloud.getWXContext() // 获取调用上下文
  const db = cloud.database()
  
  // 获取用户openid
  const openid = wxContext.OPENID
  console.log('云函数获取到的openid:', openid)
  
  console.log('收到请求参数：', event)
  console.log('调用上下文：', wxContext)
  
  try {
    // 参数验证
    if (!goodsId) {
      console.log('缺少商品ID')
      return {
        code: 400,
        message: '缺少商品ID'
      }
    }

    if (status !== 0 && status !== 1) {
      console.log('状态值无效:', status)
      return {
        code: 400,
        message: '状态值无效'
      }
    }

    // 首先检查商品是否存在
    try {
      const checkResult = await db.collection('goods').doc(goodsId).get()
      console.log('检查商品是否存在:', checkResult)
      
      if (!checkResult.data) {
        return {
          code: 404,
          message: '商品不存在'
        }
      }
    } catch (checkErr) {
      console.error('查询商品失败:', checkErr)
      return {
        code: 500,
        message: '查询商品失败',
        error: checkErr
      }
    }

    console.log('准备更新商品状态，ID:', goodsId, '新状态:', status)
    
    // 更新商品状态
    try {
      const result = await db.collection('goods').doc(goodsId).update({
        data: {
          status: status,
          updatedAt: db.serverDate()
        }
      })
      
      console.log('更新结果：', result)
      
      if (result.stats.updated === 1) {
        return {
          code: 200,
          message: status === 1 ? '上架成功' : '下架成功',
          data: result
        }
      } else {
        return {
          code: 500,
          message: '更新失败，影响记录数为0',
          data: result
        }
      }
    } catch (updateErr) {
      console.error('更新商品状态失败:', updateErr)
      return {
        code: 500,
        message: '更新商品状态失败',
        error: updateErr
      }
    }
  } catch (err) {
    console.error('[更新商品状态失败] 未捕获的错误:', err)
    return {
      code: 500,
      message: '系统错误，请稍后重试',
      error: err
    }
  }
} 