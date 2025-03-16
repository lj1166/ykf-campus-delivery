// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

// 云函数入口函数
exports.main = async (event, context) => {
  const { goodsId, imageUrl } = event
  const wxContext = cloud.getWXContext() // 获取调用上下文
  const db = cloud.database()
  
  // 获取用户openid
  const openid = wxContext.OPENID
  console.log('云函数获取到的openid:', openid)
  
  console.log('删除商品请求参数：', event)
  
  try {
    // 参数验证
    if (!goodsId) {
      return {
        code: 400,
        message: '缺少商品ID'
      }
    }

    // 删除商品记录
    console.log('准备删除商品，ID:', goodsId)
    const deleteResult = await db.collection('goods').doc(goodsId).remove()
    console.log('删除商品结果：', deleteResult)

    // 如果有图片URL，也删除图片文件
    if (imageUrl) {
      console.log('准备删除商品图片:', imageUrl)
      const fileResult = await cloud.deleteFile({
        fileList: [imageUrl]
      })
      console.log('删除图片结果：', fileResult)
    }

    return {
      code: 200,
      message: '删除成功',
      data: deleteResult
    }
  } catch (err) {
    console.error('[删除商品失败]', err)
    return {
      code: 500,
      message: '系统错误，请稍后重试',
      error: err
    }
  }
} 