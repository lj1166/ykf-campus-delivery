const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event, context) => {
  try {
    const wxContext = cloud.getWXContext();
    const openid = wxContext.OPENID;
    
    if (!openid) {
      return { success: false, message: '用户未登录' };
    }
    
    // 查询用户的充值记录
    const records = await db.collection('recharge_orders')
      .where({ openid })
      .orderBy('createTime', 'desc')
      .get();
    
    return {
      success: true,
      data: records.data
    };
  } catch (error) {
    console.error('获取充值记录失败', error);
    return {
      success: false,
      message: '获取充值记录失败',
      error
    };
  }
}; 