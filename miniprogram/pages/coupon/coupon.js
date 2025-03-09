Page({
  data: {
    activeTab: 0,
    tabs: ['未使用', '已使用', '已过期'],
    coupons: [],
    loading: false,
    cacheExpiration: {
      unused: 10 * 60 * 1000, // 未使用优惠券缓存10分钟
      used: 30 * 24 * 60 * 60 * 1000, // 已使用优惠券缓存30天
      expired: 30 * 24 * 60 * 60 * 1000 // 已过期优惠券缓存30天
    },
    isSelectMode: false,
    orderAmount: 0
  },

  onLoad(options) {
    // 检查是否是选择模式
    if (options.mode === 'select') {
      this.setData({
        isSelectMode: true,
        orderAmount: parseFloat(options.amount) || 0
      });
    }
    this.fetchCoupons(); // 移除强制刷新参数
  },

  onShow() {
    // 强制刷新当前标签页的数据
    this.fetchCoupons(true);
  },

  // 切换标签页
  onTabChange(e) {
    const newTab = e.detail.index;
    this.setData({
      activeTab: newTab
    });
    // 仅对未使用标签页强制刷新
    const forceRefresh = newTab === 0;
    this.fetchCoupons(forceRefresh);
  },

  // 选择优惠券（从结算页面进入时）
  selectCoupon(e) {
    if (!this.data.isSelectMode) return;
    
    const index = e.currentTarget.dataset.index;
    const coupon = this.data.coupons[index];
    
    // 检查优惠券是否可用
    if (this.data.orderAmount < coupon.min_purchase) {
      wx.showToast({
        title: `订单金额未满${coupon.min_purchase}元`,
        icon: 'none'
      });
      return;
    }

    // 计算优惠金额
    const discountAmount = Math.min(coupon.value, this.data.orderAmount);

    // 获取页面实例
    const pages = getCurrentPages();
    const prevPage = pages[pages.length - 2]; // 获取上一个页面

    // 更新上一页的数据
    if (prevPage) {
      prevPage.setData({
        selectedCoupon: coupon,
        discountAmount: discountAmount,
        couponText: `省${discountAmount}元`
      });
    }

    // 清除所有优惠券缓存，确保下次获取最新数据
    wx.removeStorageSync('user_coupons_unused');
    wx.removeStorageSync('user_coupons_used');
    
    // 返回上一页
    wx.navigateBack({
      success: () => {
        wx.showToast({
          title: '优惠券使用成功',
          icon: 'success'
        });
      }
    });
  },

  // 去使用优惠券（从优惠券列表页面进入）
  goToCategories(e) {
    const coupon = e.currentTarget.dataset.coupon;
    
    // 将优惠券信息保存到全局数据
    const app = getApp();
    app.globalData.selectedCoupon = coupon;
    
    // 跳转到分类页面
    wx.switchTab({
      url: '/pages/categories/categories',
      success: () => {
        wx.showToast({
          title: `满${coupon.min_purchase}元可用`,
          icon: 'none',
          duration: 2000
        });
      }
    });
  },

  // 获取优惠券列表
  async fetchCoupons(forceRefresh = false) {
    const status = this.data.activeTab === 0 ? 'unused' : 
                  this.data.activeTab === 1 ? 'used' : 
                  'expired';
    
    // 检查缓存
    const cacheKey = `user_coupons_${status}`;
    const cachedData = wx.getStorageSync(cacheKey);
    const currentTime = new Date().getTime();
    
    // 如果有缓存且不是强制刷新，尝试使用缓存
    if (cachedData && !forceRefresh) {
      try {
        const { data, timestamp } = JSON.parse(cachedData);
        // 根据不同状态使用不同的缓存过期时间
        const cacheExpiration = this.data.cacheExpiration[status];
        
        // 如果缓存未过期，直接使用
        if (timestamp && (currentTime - timestamp < cacheExpiration)) {
          console.log(`使用${status}优惠券缓存数据`);
          this.setData({ coupons: data });
          return;
        }
      } catch (e) {
        console.error('解析优惠券缓存数据失败:', e);
      }
    }
    
    this.setData({ loading: true });
    try {
      // 调用云函数获取用户优惠券列表
      const result = await wx.cloud.callFunction({
        name: 'coupon',
        data: {
          action: 'getUserCoupons',
          status: status
        }
      });

      if (result.result.code === 0) {
        // 处理优惠券数据，添加有效期和状态信息
        const coupons = result.result.data.map(coupon => {
          const now = new Date().getTime();
          const validFrom = new Date(coupon.valid_from).getTime();
          const validTo = new Date(coupon.valid_to).getTime();
          
          return {
            ...coupon,
            validDateRange: `${coupon.valid_from} ~ ${coupon.valid_to}`,
            isValid: now >= validFrom && now <= validTo
          };
        });

        // 根据状态过滤优惠券
        const filteredCoupons = coupons.filter(coupon => {
          const now = new Date().getTime();
          const validTo = new Date(coupon.valid_to).getTime();

          if (status === 'unused') {
            // 未使用：状态为unused且未过期
            return coupon.status === 'unused' && now <= validTo;
          } else if (status === 'used') {
            // 已使用：状态为used
            return coupon.status === 'used';
          } else {
            // 已过期：状态为unused且已过期
            return coupon.status === 'unused' && now > validTo;
          }
        });

        this.setData({ coupons: filteredCoupons });
        
        // 保存到缓存
        console.log(`保存${status}优惠券数据到缓存`);
        wx.setStorageSync(cacheKey, JSON.stringify({
          data: filteredCoupons,
          timestamp: currentTime
        }));
      } else {
        wx.showToast({
          title: result.result.message || '获取优惠券失败',
          icon: 'none'
        });
      }
    } catch (error) {
      console.error('获取优惠券失败:', error);
      wx.showToast({
        title: '获取优惠券失败',
        icon: 'none'
      });
    } finally {
      this.setData({ loading: false });
    }
  }
})