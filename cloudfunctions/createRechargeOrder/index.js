const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async (event, context) => {
  try {
    const wxContext = cloud.getWXContext();
    const openid = wxContext.OPENID;
    
    if (!openid) {
      return { success: false, message: '用户未登录' };
    }
    
    const { amount, pointsAdded } = event;
    
    if (!amount || amount <= 0) {
      return { success: false, message: '充值金额无效' };
    }
    
    // 创建充值订单
    const orderResult = await db.collection('recharge_orders').add({
      data: {
        openid,
        amount,
        pointsAdded,
        status: 'success',
        createTime: new Date()
      }
    });
    
    // 更新用户余额和积分
    await db.collection('users').where({
      openid
    }).update({
      data: {
        balance: _.inc(amount),
        points: _.inc(pointsAdded)
      }
    });
    
    return {
      success: true,
      orderid: orderResult._id
    };
  } catch (error) {
    console.error('充值失败', error);
    return {
      success: false,
      message: '充值处理失败',
      error
    };
  }
}; 