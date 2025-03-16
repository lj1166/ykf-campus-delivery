// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  
  console.log('云函数入口参数:', event)
  console.log('当前用户openid:', openid)

  switch (event.action) {
    case 'getCouponStatus':
      return await getCouponStatus(openid)
    case 'receiveCoupon':
      return await receiveCoupon(openid, event.couponId)
    default:
      return {
        code: -1,
        message: '未知操作'
      }
  }
}

// 获取优惠券状态
async function getCouponStatus(openid) {
  try {
    console.log('开始获取优惠券列表...')
    // 获取所有生效状态的优惠券
    const couponsRes = await db.collection('coupons')
      .where({
        status: 'active'
      })
      .get()
    console.log('优惠券列表:', couponsRes.data)

    if (!couponsRes.data || couponsRes.data.length === 0) {
      console.log('没有找到任何有效优惠券')
      return {
        code: 0,
        data: [],
        message: '暂无优惠券'
      }
    }

    const coupons = couponsRes.data

    console.log('开始获取用户已领取的优惠券...')
    // 获取用户已领取的优惠券
    const userCouponsRes = await db.collection('user_coupons')
      .where({
        user_openid: openid
      })
      .get()
    
    console.log('用户已领取的优惠券:', userCouponsRes.data)
    const userCoupons = userCouponsRes.data

    // 整合优惠券状态
    const couponsWithStatus = coupons.map(coupon => {
      const isReceived = userCoupons.some(uc => uc.coupon_id === coupon._id)
      const remainingQuantity = coupon.remainingQuantity || 0
      const isExhausted = remainingQuantity <= 0

      return {
        ...coupon,
        isReceived,
        isExhausted,
        remainingQuantity
      }
    })

    console.log('处理后的优惠券数据:', couponsWithStatus)
    return {
      code: 0,
      data: couponsWithStatus,
      message: 'success'
    }
  } catch (error) {
    console.error('获取优惠券状态失败:', error)
    return {
      code: -1,
      message: '获取优惠券状态失败',
      error: error.message
    }
  }
}

// 领取优惠券
async function receiveCoupon(openid, couponId) {
  console.log('开始领取优惠券, openid:', openid, 'couponId:', couponId)
  const transaction = await db.startTransaction()
  
  try {
    // 检查优惠券是否存在且状态为active
    const coupon = await transaction.collection('coupons')
      .doc(couponId)
      .get()
      .then(res => res.data)

    console.log('查询到的优惠券信息:', coupon)
    if (!coupon || coupon.status !== 'active') {
      await transaction.rollback()
      return {
        code: -1,
        message: '优惠券不存在或已失效'
      }
    }

    // 检查是否已领取
    const hasReceived = await transaction.collection('user_coupons')
      .where({
        user_openid: openid,
        coupon_id: couponId
      })
      .count()
      .then(res => res.total > 0)

    console.log('是否已领取:', hasReceived)
    if (hasReceived) {
      await transaction.rollback()
      return {
        code: -1,
        message: '您已领取过此优惠券'
      }
    }

    // 检查剩余数量
    if (coupon.remainingQuantity <= 0) {
      await transaction.rollback()
      return {
        code: -1,
        message: '优惠券已领完'
      }
    }

    // 更新优惠券剩余数量
    await transaction.collection('coupons')
      .doc(couponId)
      .update({
        data: {
          remainingQuantity: _.inc(-1)
        }
      })

    // 领取优惠券
    const addResult = await transaction.collection('user_coupons').add({
      data: {
        _id: `${couponId}_${openid}_${Date.now()}`,
        user_openid: openid,
        coupon_id: couponId,
        issued_at: db.serverDate(),
        min_purchase: coupon.minPurchase,
        name: coupon.name,
        status: 'unused',
        valid_from: coupon.validFrom,
        valid_to: coupon.validTo,
        value: coupon.value
      }
    })

    console.log('添加优惠券记录结果:', addResult)
    await transaction.commit()

    return {
      code: 0,
      message: '领取成功'
    }
  } catch (error) {
    console.error('领取优惠券失败:', error)
    await transaction.rollback()
    return {
      code: -1,
      message: '领取优惠券失败',
      error: error.message
    }
  }
} 