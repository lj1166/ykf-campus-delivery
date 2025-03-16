// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

// 云函数入口函数
exports.main = async (event, context) => {
  try {
    const db = cloud.database()
    
    // 为goods集合的category_id字段创建索引
    const result = await db.createIndex({
      collection: 'goods',
      indexes: [{
        name: 'category_id_index',
        key: {
          category_id: 1
        },
        unique: false
      }]
    })
    
    return {
      code: 200,
      message: '索引创建成功',
      data: result
    }
  } catch (error) {
    console.error('创建索引失败：', error)
    return {
      code: 500,
      message: '创建索引失败',
      error: error
    }
  }
}