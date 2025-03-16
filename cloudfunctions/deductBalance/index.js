// 云函数入口文件
const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  
  if (!openid) {
    return {
      success: false,
      message: '用户未登录'
    };
  }
  
  const { orderId, amount } = event;
  
  if (!orderId) {
    return {
      success: false,
      message: '缺少订单ID'
    };
  }
  
  if (!amount || amount <= 0) {
    return {
      success: false,
      message: '金额无效'
    };
  }
  
  try {
    // 使用事务确保数据一致性
    const transaction = await db.startTransaction();
    
    // 查询用户余额
    const userRes = await transaction.collection('users').where({ _openid: openid }).get();
    
    if (!userRes.data || userRes.data.length === 0) {
      await transaction.rollback();
      return {
        success: false,
        message: '用户不存在'
      };
    }
    
    const user = userRes.data[0];
    const balance = user.balance || 0;
    
    // 检查余额是否足够
    if (balance < amount) {
      await transaction.rollback();
      return {
        success: false,
        message: '余额不足'
      };
    }
    
    // 扣除用户余额
    await transaction.collection('users').doc(user._id).update({
      data: {
        balance: db.command.inc(-amount)
      }
    });
    
    // 添加余额变动记录
    await transaction.collection('balance_records').add({
      data: {
        openid,
        orderId,
        amount: -amount,
        type: 'payment',
        createTime: new Date(),
        remark: `订单支付：${orderId}`
      }
    });
    
    // 提交事务
    await transaction.commit();
    
    return {
      success: true,
      message: '支付成功',
      newBalance: balance - amount
    };
  } catch (error) {
    console.error('扣除余额失败：', error);
    return {
      success: false,
      message: '扣除余额失败',
      error
    };
  }
}; 