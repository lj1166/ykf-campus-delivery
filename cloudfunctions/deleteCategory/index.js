// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

// 云函数入口函数
exports.main = async (event, context) => {
  const { categoryId } = event
  
  if (!categoryId) {
    return {
      code: 400,
      message: '分类ID不能为空'
    }
  }

  const transaction = await db.startTransaction()

  try {
    // 1. 获取该分类下所有商品的图片路径
    const goodsWithImages = await db.collection('goods')
      .where({
        category_id: categoryId
      })
      .field({
        image: true
      })
      .get()

    // 收集需要删除的图片文件ID
    const imageFileIds = goodsWithImages.data
      .map(item => item.image)
      .filter(image => image && image.trim() !== '')

    // 如果有图片需要删除
    if (imageFileIds.length > 0) {
      try {
        // 从云存储中删除图片
        await cloud.deleteFile({
          fileList: imageFileIds
        })
      } catch (error) {
        console.error('删除商品图片失败：', error)
      }
    }

    // 2. 删除分类
    await transaction.collection('category').doc(categoryId).remove()
    
    // 3. 删除该分类下的所有商品
    const goodsResult = await transaction.collection('goods')
      .where({
        category_id: categoryId
      })
      .remove()

    // 提交事务
    await transaction.commit()

    return {
      code: 200,
      message: '删除成功',
      data: {
        deletedCategory: 1,
        deletedGoods: goodsResult.stats.removed
      }
    }
  } catch (err) {
    // 如果失败，回滚事务
    await transaction.rollback()
    
    return {
      code: 500,
      message: '删除失败',
      error: err
    }
  }
}