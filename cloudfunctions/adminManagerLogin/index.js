// 云函数入口文件
const cloud = require('wx-server-sdk')
const CryptoJS = require('crypto-js')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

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

    // 先查询用户信息获取盐值
    const { data } = await adminCollection.where({
      username: username
    }).get()

    // 验证用户是否存在
    if (data.length === 0) {
      return {
        code: 401,
        message: '账号或密码错误'
      }
    }

    const user = data[0]
    
    // 使用相同的盐值对输入的密码进行加密
    const hashedPassword = CryptoJS.SHA256(password + user.salt).toString()
    
    // 验证密码是否匹配
    if (hashedPassword !== user.password) {
      console.log('密码验证失败:', {
        inputHash: hashedPassword,
        storedHash: user.password
      })
      return {
        code: 401,
        message: '账号或密码错误'
      }
    }

    // 验证用户角色，只允许admin角色
    if (user.role !== 'admin') {
      return {
        code: 403,
        message: '无权限访问'
      }
    }

    console.log('登录成功:', username)
    return {
      code: 200,
      message: '登录成功',
      data: {
        userId: user._id,
        username: user.username,
        role: user.role
      }
    }

  } catch (error) {
    console.error('登录错误:', error)
    return {
      code: 500,
      message: '服务器错误'
    }
  }
}