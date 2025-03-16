// 云函数入口文件
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV }) // 使用当前云环境

// 云函数入口函数
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const db = cloud.database()
  const _ = db.command

  switch (event.action) {
    case 'getUserCoupons':
      try {
        const now = new Date().toISOString().split('T')[0]; // 获取当前日期 YYYY-MM-DD
        
        // 构建查询条件
        let query = {
          user_openid: wxContext.OPENID // 使用云函数上下文中的OPENID
        };

        // 根据状态参数设置查询条件
        switch (event.status) {
          case 0: // 未使用
            query.status = 'unused';
            query.valid_to = _.gte(now);
            break;
          case 1: // 已使用
            query.status = 'used';
            break;
          case 2: // 已过期
            query.status = 'unused';
            query.valid_to = _.lt(now);
            break;
        }

        console.log('查询条件:', query);

        // 查询优惠券列表
        const res = await db.collection('user_coupons')
          .where(query)
          .orderBy('issued_at', 'desc')
          .get();

        console.log('查询结果:', res.data);

        return {
          code: 0,
          message: '获取成功',
          data: res.data
        };
      } catch (error) {
        console.error('获取用户优惠券失败:', error);
        return {
          code: -1,
          message: '获取优惠券失败',
          error: error
        };
      }

    case 'receive':
      try {
        const { couponId } = event
        console.log('接收到的参数:', { couponId, openid: wxContext.OPENID })

        // 1. 检查用户是否已领取过该优惠券
        const existingCoupon = await db.collection('user_coupons')
          .where({
            coupon_id: couponId,
            user_openid: wxContext.OPENID
          })
          .get()
        console.log('查询已领取优惠券结果:', existingCoupon)

        if (existingCoupon.data.length > 0) {
          return {
            code: 1,
            message: '您已领取过此优惠券'
          }
        }

        // 2. 获取优惠券信息并检查剩余数量
        const coupon = await db.collection('coupons').doc(couponId).get()
        console.log('优惠券信息:', coupon)
        
        if (!coupon.data) {
          return {
            code: -1,
            message: '优惠券不存在'
          }
        }

        // 确保 remainingQuantity 是数值类型
        const remainingQuantity = parseInt(coupon.data.remainingQuantity)
        if (isNaN(remainingQuantity) || remainingQuantity <= 0) {
          return {
            code: 2,
            message: '优惠券已领完'
          }
        }

        // 3. 开始事务处理
        const transaction = await db.startTransaction()
        try {
          // 3.1 更新优惠券剩余数量
          const updateResult = await transaction.collection('coupons').doc(couponId).update({
            data: {
              remainingQuantity: remainingQuantity - 1
            }
          })
          console.log('更新优惠券数量结果:', updateResult)

          // 3.2 在用户优惠券表中添加记录
          const addResult = await transaction.collection('user_coupons').add({
            data: {
              coupon_id: couponId,
              user_openid: wxContext.OPENID,
              issued_at: db.serverDate(),
              min_purchase: Number(coupon.data.minPurchase),
              name: coupon.data.name,
              status: 'unused',
              valid_from: coupon.data.validFrom,
              valid_to: coupon.data.validTo,
              value: Number(coupon.data.value)
            }
          })
          console.log('添加用户优惠券记录结果:', addResult)

          // 提交事务
          await transaction.commit()
          console.log('事务提交成功')

          return {
            code: 0,
            message: '领取成功'
          }
        } catch (err) {
          // 回滚事务
          await transaction.rollback()
          console.error('事务执行失败:', err)
          return {
            code: -1,
            message: '领取失败：' + (err.message || '事务执行错误'),
            error: err
          }
        }
      } catch (error) {
        console.error('领取优惠券失败，详细错误:', error)
        return {
          code: -1,
          message: '领取失败：' + (error.message || '未知错误'),
          error: error
        }
      }

    default:
      return {
        code: -1,
        message: '未知的操作类型'
      }
  }
} 