// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const db = cloud.database()
  const { avatarUrl } = event

  if (!avatarUrl) {
    return {
      success: false,
      error: '头像地址不能为空'
    }
  }

  try {
    // 开始数据库事务
    const transaction = await db.startTransaction()

    try {
      // 获取用户信息
      const userRes = await transaction.collection('users').where({
        _openid: wxContext.OPENID
      }).get()

      // 删除旧头像
      if (userRes.data.length > 0 && userRes.data[0].avatarFileID) {
        try {
          await cloud.deleteFile({
            fileList: [userRes.data[0].avatarFileID]
          })
        } catch (err) {
          console.warn('删除旧头像失败，继续上传新头像:', err)
        }
      }

      // 上传新头像到云存储
      const cloudPath = `users/avatar_${wxContext.OPENID}_${Date.now()}.jpg`
      const uploadRes = await cloud.uploadFile({
        cloudPath,
        fileContent: avatarUrl
      })

      if (!uploadRes.fileID) {
        throw new Error('上传文件失败')
      }

      // 更新或创建用户记录
      if (userRes.data.length > 0) {
        await transaction.collection('users').where({
          _openid: wxContext.OPENID
        }).update({
          data: {
            avatarFileID: uploadRes.fileID,
            updateTime: db.serverDate()
          }
        })
      } else {
        await transaction.collection('users').add({
          data: {
            _openid: wxContext.OPENID,
            avatarFileID: uploadRes.fileID,
            createTime: db.serverDate(),
            updateTime: db.serverDate()
          }
        })
      }

      // 提交事务
      await transaction.commit()

      return {
        success: true,
        fileID: uploadRes.fileID,
        openid: wxContext.OPENID
      }

    } catch (err) {
      // 回滚事务
      await transaction.rollback()
      throw err
    }

  } catch (err) {
    console.error('头像上传失败:', err)
    return {
      success: false,
      error: err.message || '头像上传失败，请重试'
    }
  }
}