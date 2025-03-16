// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

const db = cloud.database()
const bannersCollection = db.collection('banners')
const _ = db.command

// 云函数入口函数
exports.main = async (event, context) => {
  const { action, banner, id } = event
  
  switch (action) {
    case 'add':
      return addBanner(banner)
    case 'list':
      return listBanners()
    case 'update':
      return updateBanner(id, banner)
    case 'delete':
      return deleteBanner(id)
    default:
      return {
        success: false,
        message: '未知操作'
      }
  }
}

// 添加轮播图
async function addBanner(banner) {
  try {
    const result = await bannersCollection.add({
      data: {
        ...banner,
        createTime: db.serverDate()
      }
    })
    
    return {
      success: true,
      data: result._id
    }
  } catch (err) {
    console.error('添加轮播图失败', err)
    return {
      success: false,
      message: '添加轮播图失败'
    }
  }
}

// 获取轮播图列表
async function listBanners() {
  try {
    const { data } = await bannersCollection.orderBy('order', 'asc').get()
    return {
      success: true,
      data
    }
  } catch (err) {
    console.error('获取轮播图列表失败', err)
    return {
      success: false,
      message: '获取轮播图列表失败'
    }
  }
}

// 更新轮播图
async function updateBanner(id, banner) {
  try {
    await bannersCollection.doc(id).update({
      data: {
        ...banner,
        updateTime: db.serverDate()
      }
    })
    
    return {
      success: true
    }
  } catch (err) {
    console.error('更新轮播图失败', err)
    return {
      success: false,
      message: '更新轮播图失败'
    }
  }
}

// 删除轮播图
async function deleteBanner(id) {
  try {
    // 首先获取轮播图信息，以获取图片URL
    const { data } = await bannersCollection.doc(id).get()
    
    // 删除数据库中的记录
    await bannersCollection.doc(id).remove()
    
    // 如果有图片，删除云存储中的图片
    if (data && data.imageUrl) {
      try {
        await cloud.deleteFile({
          fileList: [data.imageUrl]
        })
      } catch (error) {
        console.error('删除图片失败', error)
        // 继续执行，即使图片删除失败
      }
    }
    
    return {
      success: true
    }
  } catch (err) {
    console.error('删除轮播图失败', err)
    return {
      success: false,
      message: '删除轮播图失败'
    }
  }
} 