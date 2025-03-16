// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const db = cloud.database()
  
  // 获取用户openid
  const openid = wxContext.OPENID
  console.log('云函数获取到的openid:', openid)
  
  try {
    // 参数验证
    if (!event.name || !event.description || !event.price || !event.image || !event.category_id) {
      return {
        code: 400,
        message: '请提供完整的商品信息'
      }
    }

    // 构建商品数据
    const goodsData = {
      name: event.name,
      description: event.description,
      price: event.price,
      specs: event.specs || [],
      image: event.image,
      category_id: event.category_id,
      status: 1, // 默认上架状态
      createTime: db.serverDate(),
      updateTime: db.serverDate(),
      _openid: openid // 使用云函数上下文中的openid
    }
    
    // 添加商品到数据库
    const result = await db.collection('goods').add({
      data: goodsData
    })
    
    return {
      code: 200,
      message: '保存成功',
      data: result
    }
  } catch (error) {
    console.error('保存商品失败:', error)
    return {
      code: 500,
      message: '保存失败: ' + error.message,
      error
    }
  }
}