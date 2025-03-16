// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
})

const db = cloud.database()

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const {
    nickname,
    address,
    deliveryTime,
    deliveryMethod,
    items,
    totalAmount,
    remark,
    qunhao
  } = event

  try {
    // 检查配送时间格式是否正确
    const deliveryTimeValue = new Date(deliveryTime).getTime()
    if (isNaN(deliveryTimeValue)) {
      return {
        success: false,
        message: '配送时间格式不正确'
      }
    }

    // 处理备注信息
    const processedRemark = typeof remark === 'string' ? remark.trim() : '';
    console.log('处理订单备注:', {
      originalRemark: remark,
      processedRemark: processedRemark,
      remarkType: typeof remark
    });

    // 使用时间戳加随机数生成订单号
    const generateOrderId = () => {
      const timestamp = Date.now().toString()
      const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0')
      return `${timestamp}${random}`
    }

    // 生成订单号
    const orderId = generateOrderId()

    // 准备订单数据
    const orderData = {
      openid: wxContext.OPENID,
      order_id: orderId,
      nickname: nickname || '未设置昵称',
      address: address,
      deliveryTime: deliveryTimeValue, // 使用时间戳存储配送时间
      deliveryMethod: deliveryMethod,
      items: items.map(item => ({
        name: item.name,
        selectedSpecs: item.selectedSpecs
      })),
      totalAmount: totalAmount,
      remark: processedRemark, // 使用处理后的备注
      qunhao: qunhao || '',
      createTime: Date.now(), // 使用时间戳
      updateTime: Date.now(), // 添加更新时间，用于增量更新
      status: null  // 初始化status字段为null，表示订单创建但未支付
    };

    // 记录完整的订单数据日志
    console.log('准备创建订单，订单数据:', orderData);

    // 创建订单
    const result = await db.collection('orders').add({
      data: orderData
    });

    console.log('订单创建成功，订单ID:', result._id);

    return {
      success: true,
      orderId: orderId,
      _id: result._id,
      message: '订单创建成功'
    }
  } catch (err) {
    console.error('创建订单失败:', err)
    return {
      success: false,
      message: '创建订单失败',
      error: err
    }
  }
} 