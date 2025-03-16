// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  
  console.log('获取用户邀请状态', { openid })

  try {
    const userResult = await db.collection('users').where({
      _openid: openid
    }).get()
    
    if (userResult.data.length === 0) {
      console.log('未找到用户数据')
      return {
        success: false,
        error: 'user_not_found',
        message: '未找到用户数据'
      }
    }
    
    const userData = userResult.data[0]
    console.log('用户数据:', userData)
    
    return {
      success: true,
      data: {
        inviteCode: userData.inviteCode || '',
        hasInviteCode: !!userData.inviteCode,
        hasExchanged: !!userData.inviterCode,
        inviteCount: userData.inviteCount || 0,
        totalPoints: userData.points || 0
      }
    }
    
  } catch (error) {
    console.error('获取邀请状态失败:', error)
    return {
      success: false,
      error: 'query_failed',
      message: '获取邀请状态失败'
    }
  }
} 