// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()
const _ = db.command

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  const { inviteCode, exchangePoints, invitePoints } = event
  
  console.log('开始处理邀请码兑换', {
    openid,
    inviteCode,
    exchangePoints,
    invitePoints
  })

  try {
    // 1. 获取当前用户信息
    const userResult = await db.collection('users').where({
      _openid: openid
    }).get()
    
    if (userResult.data.length === 0) {
      console.error('未找到用户数据')
      return {
        success: false,
        error: 'user_not_found',
        message: '用户数据异常'
      }
    }
    
    const currentUser = userResult.data[0]
    console.log('当前用户数据:', currentUser)
    
    // 2. 检查是否已经兑换过邀请码
    if (currentUser.inviterCode) {
      console.log('用户已兑换过邀请码:', currentUser.inviterCode)
      return {
        success: false,
        error: 'already_exchanged',
        message: '您已兑换过邀请码'
      }
    }
    
    // 2.5 检查用户储值是否满足要求
    if (!currentUser.balance || currentUser.balance < 1) {
      console.log('用户储值不足:', currentUser.balance || 0)
      return {
        success: false,
        error: 'insufficient_balance',
        message: '储值需满1元才能兑换'
      }
    }
    
    // 3. 检查是否是自己的邀请码
    if (currentUser.inviteCode === inviteCode) {
      console.log('用户尝试使用自己的邀请码')
      return {
        success: false,
        error: 'self_invite',
        message: '不能使用自己的邀请码'
      }
    }
    
    // 4. 查找邀请人
    const inviterResult = await db.collection('users').where({
      inviteCode: inviteCode
    }).get()
    
    if (inviterResult.data.length === 0) {
      console.error('未找到匹配的邀请码')
      
      // 记录所有邀请码以便调试
      const allUsers = await db.collection('users').get()
      console.log('数据库中的所有邀请码:')
      allUsers.data.forEach(user => {
        console.log(`用户ID: ${user._id}, 邀请码: ${user.inviteCode || '无'}`)
      })
      
      return {
        success: false,
        error: 'invalid_code',
        message: '无效的邀请码'
      }
    }
    
    const inviter = inviterResult.data[0]
    console.log('找到邀请人:', inviter)
    
    // 6. 更新被邀请人数据
    await db.collection('users').doc(currentUser._id).update({
      data: {
        inviterCode: inviteCode,
        points: _.inc(exchangePoints),
        exchangeTime: db.serverDate()
      }
    })
    console.log('被邀请人数据更新成功')
    
    // 7. 更新邀请人数据 - 只增加邀请计数和积分
    await db.collection('users').doc(inviter._id).update({
      data: {
        inviteCount: _.inc(1),  // 邀请人数+1
        points: _.inc(invitePoints)  // 增加积分
      }
    })
    console.log('邀请人数据更新成功')
    
    return {
      success: true,
      message: '兑换成功'
    }
    
  } catch (error) {
    console.error('兑换过程中出错:', error)
    return {
      success: false,
      error: 'exchange_failed',
      message: '兑换失败',
      detail: error
    }
  }
} 