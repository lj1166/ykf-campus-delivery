Page({
  data: {
    cartList: [],
    totalPrice: 0,
    address: {
      address: '',  // 宿舍号
      detail: ''    // 门牌号
    },
    showTimeSelector: false,
    deliveryMethod: '外卖',
    deliveryMethods: ['外卖', '自提'],
    showMethodSelector: false,
    remark: '',
    couponText: '暂无可用',
    selectedCoupon: null,
    packagingFee: 0,
    deliveryFee: 0,
    discountAmount: 0,
    isSubmitting: false,  // 全局提交状态标记
    isWechatPayLoading: false, // 微信支付按钮加载状态
    isBalancePayLoading: false, // 余额支付按钮加载状态
    userInfo: {}, // 用户信息，包含余额
    showInsufficientBalance: false, // 余额不足提示
    formattedTotalAmount: '0.00' // 添加格式化后的总金额
  },

  // 更新格式化后的总金额
  updateFormattedTotal() {
    const total = this.data.totalPrice + this.data.packagingFee + this.data.deliveryFee - this.data.discountAmount;
    this.setData({
      formattedTotalAmount: total.toFixed(2)
    });
  },

  onLoad(options) {
    // 获取用户信息，包括余额
    const app = getApp();
    const userInfo = app.globalData.userInfo || {};
    
    // 从本地存储获取预选的配送方式
    const selectedDeliveryType = wx.getStorageSync('selected_delivery_type');
    if (selectedDeliveryType) {
      const deliveryMethod = selectedDeliveryType === 'self' ? '自提' : '外卖';
      this.setData({ deliveryMethod });
      // 清除存储的配送方式，避免影响下次进入
      wx.removeStorageSync('selected_delivery_type');
    }
    
    // 从全局数据获取购物车信息
    const cartList = app.globalData.cartList || [];
    const totalPrice = parseFloat(app.globalData.cartTotalPrice) || 0;
    const packagingFee = 0;
    const deliveryFee = 0;
    
    // 从全局数据获取地址信息
    const dormitoryNum = app.globalData.dormitoryNum || '';
    const roomNumber = app.globalData.roomNumber || '';
    
    // 检查是否有预选的优惠券
    const selectedCoupon = app.globalData.selectedCoupon;
    let discountAmount = 0;
    let couponText = '暂无可用';
    
    if (selectedCoupon && totalPrice >= selectedCoupon.min_purchase) {
      discountAmount = Math.min(selectedCoupon.value, totalPrice + packagingFee + deliveryFee);
      couponText = `省${discountAmount}元`;
    }
    
    this.setData({
      cartList,
      totalPrice,
      packagingFee,
      deliveryFee,
      address: {
        address: dormitoryNum,    // 宿舍号
        detail: roomNumber        // 门牌号
      },
      selectedCoupon,
      discountAmount,
      couponText,
      userInfo
    });
    
    // 更新格式化后的总金额
    this.updateFormattedTotal();
    
    // 清除全局优惠券数据
    app.globalData.selectedCoupon = null;
  },

  // 选择地址
  chooseAddress() {
    wx.showToast({
      title: '请在个人中心修改地址',
      icon: 'none'
    });
  },

  // 显示配送时间选择器
  showTimeSelector() {
    // 生成可选择的日期（今天到未来15天）
    const dates = this.generateDateOptions();
    
    // 生成时间选项（小时和分钟）
    const timeOptions = this.generateTimeOptions();
    
    this.setData({
      dateOptions: dates,
      timeOptions: timeOptions,
      selectedDate: dates[0], // 默认选择第一个日期（今天）
      selectedTime: this.getDefaultTime(), // 获取默认时间（今天则为当前时间+15分钟）
      showTimeSelector: true
    });
  },

  // 生成日期选项（今天到未来15天）
  generateDateOptions() {
    const dates = [];
    const today = new Date();
    
    for (let i = 0; i < 16; i++) { // 今天 + 15天 = 16个选项
      const date = new Date(today);
      date.setDate(today.getDate() + i);
      
      const year = date.getFullYear();
      const month = date.getMonth() + 1;
      const day = date.getDate();
      const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()];
      
      let label = '';
      if (i === 0) {
        label = `今天 (${month}月${day}日 ${weekday})`;
      } else if (i === 1) {
        label = `明天 (${month}月${day}日 ${weekday})`;
      } else {
        label = `${month}月${day}日 ${weekday}`;
      }
      
      dates.push({
        label: label,
        value: `${year}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`,
        isToday: i === 0
      });
    }
    
    return dates;
  },

  // 生成时间选项（小时和分钟）
  generateTimeOptions() {
    const timeOptions = [];
    const now = new Date();
    const currentHour = now.getHours();
    const currentMinute = now.getMinutes();
    
    // 计算今天的起始时间（当前时间+15分钟）
    const startHour = currentMinute >= 45 ? currentHour + 1 : currentHour;
    const startMinute = currentMinute >= 45 ? 0 : Math.ceil((currentMinute + 15) / 15) * 15;
    
    // 生成时间选项（每15分钟一个选项，从早上8点到晚上10点）
    for (let hour = 8; hour <= 22; hour++) {
      // 对于22点，只显示22:00这一个选项
      const maxMinute = hour === 22 ? 0 : 45;
      
      for (let minute = 0; minute <= maxMinute; minute += 15) {
        // 如果是今天，且时间早于起始时间，则跳过
        if (hour < startHour || (hour === startHour && minute < startMinute)) {
          continue;
        }
        
        const hourStr = hour.toString().padStart(2, '0');
        const minuteStr = minute.toString().padStart(2, '0');
        
        timeOptions.push({
          label: `${hourStr}:${minuteStr}`,
          value: `${hourStr}:${minuteStr}`
        });
      }
    }
    
    return timeOptions;
  },

  // 获取默认时间（今天则为当前时间+15分钟）
  getDefaultTime() {
    const now = new Date();
    const currentHour = now.getHours();
    const currentMinute = now.getMinutes();
    
    // 计算默认时间（当前时间+15分钟）
    let hour = currentMinute >= 45 ? currentHour + 1 : currentHour;
    let minute = currentMinute >= 45 ? 0 : Math.ceil((currentMinute + 15) / 15) * 15;
    
    // 如果超出营业时间，则设为明天早上8点
    if (hour < 8) {
      hour = 8;
      minute = 0;
    } else if (hour >= 22) {
      // 如果已经晚上10点后，默认选择明天早上8点
      return { label: '08:00', value: '08:00' };
    }
    
    const hourStr = hour.toString().padStart(2, '0');
    const minuteStr = minute.toString().padStart(2, '0');
    
    return { label: `${hourStr}:${minuteStr}`, value: `${hourStr}:${minuteStr}` };
  },

  // 选择日期
  onDateChange(e) {
    const index = e.detail.value;
    const selectedDate = this.data.dateOptions[index];
    
    // 如果选择的是今天，需要重新生成时间选项
    if (selectedDate.isToday) {
      const timeOptions = this.generateTimeOptions();
      this.setData({
        timeOptions: timeOptions,
        selectedDate: selectedDate,
        selectedTime: timeOptions.length > 0 ? timeOptions[0] : null
      });
    } else {
      // 如果不是今天，生成全天的时间选项
      const fullDayTimeOptions = this.generateFullDayTimeOptions();
      this.setData({
        timeOptions: fullDayTimeOptions,
        selectedDate: selectedDate,
        selectedTime: fullDayTimeOptions.length > 0 ? fullDayTimeOptions[0] : null
      });
    }
  },

  // 生成全天的时间选项（不考虑当前时间限制）
  generateFullDayTimeOptions() {
    const timeOptions = [];
    
    // 生成时间选项（每15分钟一个选项，从早上8点到晚上10点）
    for (let hour = 8; hour <= 22; hour++) {
      // 对于22点，只显示22:00这一个选项
      const maxMinute = hour === 22 ? 0 : 45;
      
      for (let minute = 0; minute <= maxMinute; minute += 15) {
        const hourStr = hour.toString().padStart(2, '0');
        const minuteStr = minute.toString().padStart(2, '0');
        
        timeOptions.push({
          label: `${hourStr}:${minuteStr}`,
          value: `${hourStr}:${minuteStr}`
        });
      }
    }
    
    return timeOptions;
  },

  // 选择时间
  onTimeChange(e) {
    const index = e.detail.value;
    this.setData({
      selectedTime: this.data.timeOptions[index]
    });
  },

  // 确认选择时间
  confirmTimeSelection() {
    if (!this.data.selectedDate || !this.data.selectedTime) {
      wx.showToast({
        title: '请选择配送时间',
        icon: 'none'
      });
      return;
    }
    
    const deliveryTime = `${this.data.selectedDate.label} ${this.data.selectedTime.label}`;
    
    this.setData({
      deliveryTime: deliveryTime,
      showTimeSelector: false
    });
  },

  // 关闭配送时间选择器
  closeTimeSelector() {
    this.setData({
      showTimeSelector: false
    });
  },

  // 显示配送方式选择器
  showMethodSelector() {
    this.setData({
      showMethodSelector: true
    });
  },

  // 选择配送方式
  selectDeliveryMethod(e) {
    this.setData({
      deliveryMethod: e.detail.value,
      showMethodSelector: false
    });
  },

  // 关闭配送方式选择器
  closeMethodSelector() {
    this.setData({
      showMethodSelector: false
    });
  },

  // 输入备注
  onRemarkInput(e) {
    try {
      const value = e.detail.value || '';
      
      // 更新备注内容
      this.setData({
        remark: value
      });

      // 如果超过100字，给出提示
      if (value.length >= 100) {
        wx.showToast({
          title: '备注最多100个字',
          icon: 'none',
          duration: 1500
        });
      }
    } catch (error) {
      console.error('处理备注输入错误:', error);
      this.setData({
        remark: ''
      });
    }
  },

  // 选择优惠券
  chooseCoupon() {
    const totalAmount = this.data.totalPrice + this.data.packagingFee + this.data.deliveryFee;
    
    wx.navigateTo({
      url: `/pages/coupon/coupon?mode=select&amount=${totalAmount}`
    });
  },

  // 计算最终支付金额
  calculateFinalAmount() {
    const totalAmount = this.data.totalPrice + this.data.packagingFee + this.data.deliveryFee;
    const finalAmount = totalAmount - this.data.discountAmount;
    return finalAmount > 0 ? finalAmount : 0;
  },

  // 计算积分倍数
  calculatePointsMultiplier(amount) {
    // 基础倍数为6
    let multiplier = 6;
    // 每消费100元增加1倍，最高20倍
    const additionalMultiplier = Math.floor(amount / 100);
    multiplier += Math.min(additionalMultiplier, 14); // 最高20倍 (6 + 14)
    return multiplier;
  },

  // 计算获得的积分
  calculatePoints(amount) {
    const multiplier = this.calculatePointsMultiplier(amount);
    // 向下取整，1元=1积分，再乘以倍数
    const points = Math.floor(amount) * multiplier;
    // 设置单次最高积分上限
    return Math.min(points, 10000); // 设置单次最高获得10000积分
  },

  // 余额支付方法
  async balancePay() {
    // 防止重复提交和其他支付方式同时进行
    if (this.data.isBalancePayLoading || this.data.isWechatPayLoading) {
      console.log('支付处理中，请勿重复操作');
      return;
    }

    // 执行基本验证
    if (!this.validateOrder()) {
      return;
    }

    // 计算最终支付金额
    const finalAmount = this.calculateFinalAmount();
    
    // 获取用户余额
    const userBalance = this.data.userInfo.balance || 0;
    
    // 检查余额是否足够
    if (userBalance < finalAmount) {
      wx.showModal({
        title: '余额不足',
        content: `您的余额为¥${userBalance.toFixed(2)}，订单金额为¥${finalAmount.toFixed(2)}，是否前往充值？`,
        confirmText: '去充值',
        success: (res) => {
          if (res.confirm) {
            // 跳转到充值页面
            wx.navigateTo({
              url: '/me/recharge/recharge'
            });
          }
        }
      });
      return;
    }
    
    // 设置余额支付按钮的加载状态
    this.setData({
      isBalancePayLoading: true,
      isSubmitting: true
    });

    wx.showLoading({
      title: '处理订单中...',
      mask: true
    });

    // 处理订单创建和支付
    this.createAndPayOrder('balance');
  },

  // 验证订单
  validateOrder() {
    // 验证地址
    if (!this.data.address.address || !this.data.address.detail) {
      this.setData({ 
        isSubmitting: false,
        isWechatPayLoading: false,
        isBalancePayLoading: false
      });
      wx.showToast({
        title: '请先设置宿舍地址',
        icon: 'none'
      });
      return false;
    }

    // 验证配送时间
    if (!this.data.deliveryTime) {
      this.setData({ 
        isSubmitting: false,
        isWechatPayLoading: false,
        isBalancePayLoading: false
      });
      wx.showToast({
        title: '请选择配送时间',
        icon: 'none'
      });
      return false;
    }

    // 验证优惠券
    if (!this.validateCoupon()) {
      this.setData({ 
        isSubmitting: false,
        isWechatPayLoading: false,
        isBalancePayLoading: false
      });
      return false;
    }
    
    return true;
  },

  // 验证优惠券
  validateCoupon() {
    if (!this.data.selectedCoupon) {
      return true; // 没有选择优惠券，验证通过
    }

    const totalAmount = this.data.totalPrice + this.data.packagingFee + this.data.deliveryFee;
    
    // 验证优惠券金额
    if (this.data.discountAmount > totalAmount) {
      wx.showToast({
        title: '优惠金额不能大于订单金额',
        icon: 'none'
      });
      return false;
    }

    // 验证最低消费
    if (totalAmount < this.data.selectedCoupon.min_purchase) {
      wx.showToast({
        title: `订单金额未满${this.data.selectedCoupon.min_purchase}元`,
        icon: 'none'
      });
      return false;
    }

    // 验证优惠券有效期（如果有）
    if (this.data.selectedCoupon.expireTime && 
        this.data.selectedCoupon.expireTime < Date.now()) {
      wx.showToast({
        title: '优惠券已过期',
        icon: 'none'
      });
      return false;
    }

    return true;
  },

  // 创建并支付订单
  async createAndPayOrder(paymentMethod) {
    const app = getApp();
    
    // 处理配送时间，使用兼容 iOS 的格式
    const deliveryTimeStr = this.data.selectedDate.value.replace(/-/g, '/') + ' ' + this.data.selectedTime.value;
    let deliveryTime;
    try {
      deliveryTime = new Date(deliveryTimeStr).getTime();
      
      // 验证时间戳是否有效
      if (isNaN(deliveryTime)) {
        throw new Error('Invalid date');
      }
    } catch (error) {
      console.error('日期转换错误:', error);
      wx.hideLoading();
      this.setData({ 
        isSubmitting: false,
        isWechatPayLoading: false,
        isBalancePayLoading: false
      });
      wx.showToast({
        title: '配送时间格式错误',
        icon: 'none'
      });
      return;
    }
    
    // 处理备注信息，确保去除首尾空格
    const remark = (this.data.remark || '').trim();
    
    // 计算最终支付金额
    const finalAmount = this.calculateFinalAmount();
    
    try {
      // 调用云函数创建订单
      const createOrderResult = await wx.cloud.callFunction({
        name: 'createOrder',
        data: {
          nickname: app.globalData.userInfo?.nickName || '未设置昵称',
          address: {
            building: this.data.address.address,
            room: this.data.address.detail
          },
          deliveryTime: deliveryTime,
          deliveryMethod: this.data.deliveryMethod,
          items: this.data.cartList.map(item => ({
            name: item.name,
            selectedSpecs: item.selectedSpecs
          })),
          totalAmount: this.data.totalPrice + this.data.packagingFee + this.data.deliveryFee,
          remark: remark,
          qunhao: app.globalData.qunhao || ''
        }
      });

      if (createOrderResult.result.success) {
        console.log('订单创建成功，订单ID:', createOrderResult.result.orderId);
        
        // 根据支付方式处理不同的支付流程
        if (paymentMethod === 'balance') {
          await this.handleBalancePayment(createOrderResult.result._id, finalAmount);
        } else {
          // 微信支付流程
          this.handleWechatPayment(createOrderResult.result._id);
        }
      } else {
        throw new Error(createOrderResult.result.message || '订单提交失败');
      }
    } catch (error) {
      wx.hideLoading();
      this.setData({ 
        isSubmitting: false,
        isWechatPayLoading: false,
        isBalancePayLoading: false
      });
      wx.showToast({
        title: error.message || '订单提交失败',
        icon: 'error'
      });
      console.error('创建订单失败：', error);
    }
  },

  // 处理微信支付
  handleWechatPayment(orderId) {
    wx.showLoading({
      title: '正在支付...',
      mask: true
    });

    // 计算最终支付金额
    const finalAmount = this.calculateFinalAmount();
    // 计算获得的积分
    const points = this.calculatePoints(finalAmount);

    // 使用setTimeout模拟支付过程
    setTimeout(async () => {
      wx.hideLoading();

      try {
        const db = wx.cloud.database();
        const app = getApp();
        
        // 1. 更新订单状态
        console.log('开始更新订单状态:', orderId);
        const updateStatusResult = await wx.cloud.callFunction({
          name: 'updateStatus',
          data: {
            orderId: orderId
          }
        });
        
        if (!updateStatusResult.result.success) {
          throw new Error(updateStatusResult.result.message || '更新订单状态失败');
        }
        console.log('订单状态更新完成');

        // 2. 更新用户积分
        const userUpdateResult = await db.collection('users').where({
          _openid: app.globalData.openid
        }).update({
          data: {
            points: db.command.inc(points)  // 增加积分
          }
        });

        if (!userUpdateResult.stats.updated) {
          throw new Error('积分更新失败');
        }

        // 更新本地用户积分
        app.globalData.userInfo.points = (app.globalData.userInfo.points || 0) + points;
        
        // 更新本地存储中的用户信息
        wx.setStorage({
          key: 'userData',
          data: {
            userInfo: app.globalData.userInfo,
            dormitoryNum: app.globalData.dormitoryNum,
            roomNumber: app.globalData.roomNumber,
            qunhao: app.globalData.qunhao
          }
        });

        // 3. 如果使用了优惠券，更新优惠券状态
        if (this.data.selectedCoupon) {
          await this.updateCouponStatus(orderId);
        }

        // 4. 显示获得积分的提示
        wx.showModal({
          title: '支付成功',
          content: `恭喜您获得${points}积分！\n本次消费${finalAmount}元\n享受${this.calculatePointsMultiplier(finalAmount)}倍积分`,
          showCancel: false,
          success: () => {
            // 清空购物车并跳转
            this.clearCartAndShowSuccess();
          }
        });

      } catch (error) {
        console.error('更新订单状态或积分失败:', error);
        // 重置所有加载状态
        this.setData({ 
          isSubmitting: false,
          isWechatPayLoading: false,
          isBalancePayLoading: false
        });
        wx.showToast({
          title: '支付状态更新失败',
          icon: 'error'
        });
      }
    }, 1500); // 模拟支付过程的时间
  },

  // 处理余额支付
  async handleBalancePayment(orderId, amount) {
    wx.showLoading({
      title: '余额支付中...',
      mask: true
    });

    try {
      // 调用云函数扣除用户余额
      const deductResult = await wx.cloud.callFunction({
        name: 'deductBalance',
        data: {
          orderId: orderId,
          amount: amount
        }
      });

      if (deductResult.result && deductResult.result.success) {
        // 更新用户余额
        const app = getApp();
        const newBalance = (this.data.userInfo.balance || 0) - amount;
        app.globalData.userInfo.balance = newBalance;
        
        // 更新本地存储中的用户余额
        wx.setStorage({
          key: 'userData',
          data: {
            userInfo: app.globalData.userInfo,
            dormitoryNum: app.globalData.dormitoryNum,
            roomNumber: app.globalData.roomNumber,
            qunhao: app.globalData.qunhao
          }
        });

        // 支付成功后，更新status字段
        const updateStatusResult = await wx.cloud.callFunction({
          name: 'updateStatus',
          data: {
            orderId: orderId
          }
        });
        
        if (!updateStatusResult.result.success) {
          throw new Error(updateStatusResult.result.message || '更新订单状态失败');
        }

        // 处理优惠券使用
        if (this.data.selectedCoupon) {
          await this.updateCouponStatus(orderId);
        }

        // 清空购物车
        this.clearCartAndShowSuccess();
      } else {
        wx.hideLoading();
        // 重置所有加载状态
        this.setData({ 
          isSubmitting: false,
          isWechatPayLoading: false,
          isBalancePayLoading: false
        });
        wx.showToast({
          title: deductResult.result?.message || '支付失败',
          icon: 'none'
        });
      }
    } catch (error) {
      wx.hideLoading();
      // 重置所有加载状态
      this.setData({ 
        isSubmitting: false,
        isWechatPayLoading: false,
        isBalancePayLoading: false
      });
      console.error('余额支付失败：', error);
      wx.showToast({
        title: '支付失败，请稍后重试',
        icon: 'none'
      });
    }
  },

  // 更新优惠券状态
  async updateCouponStatus(orderId) {
    try {
      // 再次验证优惠券是否可用
      const totalAmount = this.data.totalPrice + this.data.packagingFee + this.data.deliveryFee;
      if (!this.data.selectedCoupon || totalAmount < this.data.selectedCoupon.min_purchase) {
        throw new Error('优惠券不满足使用条件');
      }

      const updateResult = await wx.cloud.callFunction({
        name: 'updateCouponStatus',
        data: {
          couponId: this.data.selectedCoupon._id,
          orderId: orderId,
          usedTime: Date.now(),
          orderAmount: totalAmount,
          discountAmount: this.data.discountAmount,
          // 添加更多验证信息
          userOpenId: getApp().globalData.openid,
          couponMinPurchase: this.data.selectedCoupon.min_purchase,
          couponValue: this.data.selectedCoupon.value
        }
      });

      if (!updateResult.result.success) {
        throw new Error(updateResult.result.message || '优惠券使用失败');
      }

      console.log('优惠券使用成功:', this.data.selectedCoupon._id);
    } catch (error) {
      console.error('更新优惠券状态失败:', error);
      // 记录失败但不影响整体流程
      wx.showToast({
        title: '优惠券使用失败',
        icon: 'none'
      });
    }
  },

  // 清空购物车并显示成功提示
  clearCartAndShowSuccess() {
    const app = getApp();
    app.globalData.cartList = [];
    app.globalData.cartTotalCount = 0;
    app.globalData.cartTotalPrice = '0.00';

    // 显示支付成功提示
    wx.showToast({
      title: '支付成功',
      icon: 'success',
      duration: 2000,
      success: () => {
        setTimeout(() => {
          // 重置所有加载状态
          this.setData({ 
            isSubmitting: false,
            isWechatPayLoading: false,
            isBalancePayLoading: false
          });
          wx.switchTab({
            url: '/pages/categories/categories',
          });
        }, 2000);
      }
    });
  },

  // 提交订单 - 微信支付
  submitOrder() {
    // 防止重复提交和其他支付方式同时进行
    if (this.data.isWechatPayLoading || this.data.isBalancePayLoading) {
      console.log('支付处理中，请勿重复操作');
      return;
    }

    // 执行基本验证
    if (!this.validateOrder()) {
      return;
    }

    // 设置微信支付按钮的加载状态
    this.setData({
      isWechatPayLoading: true,
      isSubmitting: true
    });

    wx.showLoading({
      title: '提交订单中...',
      mask: true
    });

    // 处理订单创建和支付
    this.createAndPayOrder('wechat');
  },

  // 选择优惠券后的回调
  onShow() {
    const app = getApp();
    if (app.globalData.selectedCoupon) {
      const selectedCoupon = app.globalData.selectedCoupon;
      const totalAmount = this.data.totalPrice + this.data.packagingFee + this.data.deliveryFee;
      let discountAmount = 0;
      let couponText = '暂无可用';
      
      if (selectedCoupon && totalAmount >= selectedCoupon.min_purchase) {
        discountAmount = Math.min(selectedCoupon.value, totalAmount);
        couponText = `省${discountAmount}元`;
      }
      
      this.setData({
        selectedCoupon,
        discountAmount,
        couponText
      });
      
      // 更新格式化后的总金额
      this.updateFormattedTotal();
      
      // 清除全局优惠券数据
      app.globalData.selectedCoupon = null;
    }
  }
}) 