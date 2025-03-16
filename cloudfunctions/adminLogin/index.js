// 云函数入口文件
const cloud = require('wx-server-sdk')
const crypto = require('crypto')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

// 计算SHA256哈希值
function calculateHash(password, salt) {
  const hash = crypto.createHash('sha256')
  hash.update(password + salt)
  return hash.digest('hex')
}

// 云函数入口函数
exports.main = async (event, context) => {
  const { username, password } = event

  // 参数验证
  if (!username || !password) {
    return {
      code: 400,
      message: '请输入账号和密码'
    }
  }

  try {
    const db = cloud.database()
    const adminCollection = db.collection('admin')

    // 查询用户
    console.log('[登录请求]', { username })
    const { data } = await adminCollection.where({
      username: username
    }).get()

    // 验证用户是否存在
    if (data.length === 0) {
      console.log('[登录失败] 用户不存在:', username)
      return {
        code: 401,
        message: '账号或密码错误'
      }
    }

    const user = data[0]
    
    // 验证密码
    const hashedPassword = calculateHash(password, user.salt)
    console.log('[密码验证] 正在验证密码哈希值')
    console.log('[密码验证] 计算得到的哈希值:', hashedPassword)
    
    if (hashedPassword !== user.password) {
      console.log('[登录失败] 密码错误:', username)
      return {
        code: 401,
        message: '账号或密码错误'
      }
    }

    // 验证账号状态
    if (user.status !== 1) {
      return {
        code: 403,
        message: '账号已被禁用'
      }
    }

    // 验证用户角色
    if (user.role !== 'admin' && user.role !== 'rider') {
      return {
        code: 403,
        message: '无访问权限'
      }
    }

    // 登录成功
    return {
      code: 200,
      message: '登录成功',
      data: {
        userId: user._id,
        username: user.username,
        role: user.role
      }
    }

  } catch (err) {
    console.error('[登录失败]', err)
    return {
      code: 500,
      message: '系统错误，请稍后重试'
    }
  }
}