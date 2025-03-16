// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()

// 生成随机邀请码
function generateCode() {
  // 使用更易读的字符集，排除容易混淆的字符（如0和O，1和I）
  const characters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  
  // 生成7位邀请码
  let result = '';
  // 前4位基于时间戳
  const timestamp = Date.now().toString();
  for (let i = 0; i < 4; i++) {
    const index = parseInt(timestamp[timestamp.length - 1 - i]) % characters.length;
    result += characters[index];
  }
  
  // 后3位随机生成
  for (let i = 0; i < 3; i++) {
    const randomIndex = Math.floor(Math.random() * characters.length);
    result += characters[randomIndex];
  }
  
  return result;
}

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  
  console.log('生成邀请码', { openid })

  try {
    // 检查用户是否已有邀请码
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
    
    const userData = userResult.data[0]
    
    // 如果用户已有邀请码，直接返回
    if (userData.inviteCode) {
      console.log('用户已有邀请码:', userData.inviteCode)
      return {
        success: true,
        inviteCode: userData.inviteCode,
        message: '已有邀请码'
      }
    }
    
    // 生成新的邀请码
    const inviteCode = generateCode()
    console.log('生成的邀请码:', inviteCode)
    
    // 更新用户数据
    await db.collection('users').doc(userData._id).update({
      data: {
        inviteCode: inviteCode,
        inviteCount: 0,  // 初始化邀请计数为0，替代invitees数组
        points: userData.points || 0  // 保留现有积分或初始化为0
      }
    })
    
    return {
      success: true,
      inviteCode: inviteCode,
      message: '邀请码生成成功'
    }
    
  } catch (error) {
    console.error('生成邀请码失败:', error)
    return {
      success: false,
      error: 'generate_failed',
      message: '生成邀请码失败'
    }
  }
} 