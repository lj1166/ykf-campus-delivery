Page({
  data: {
    banners: [],
    notices: [
      "欢迎光临，新用户首单立减10元！",
      "本周特惠：全场饮品第二杯半价！",
      "会员日活动：每周三储值送20%！",
      "邀请好友注册，双方各得5元优惠券！"
    ],
    currentNotice: "",
    noticeIndex: 0,
    coupons: [],
    // 添加缓存配置
    cacheExpiration: {
      banners: 12 * 60 * 60 * 1000, // 轮播图缓存12小时
      coupons: 12 * 60 * 60 * 1000  // 优惠券缓存12小时
    },
    defaultBannerImage: '../../images/default-banner.png', // 添加默认图片
    isRefreshing: false, // 添加刷新状态标记
    lastBannerUpdate: null, // 添加最后更新时间标记
    isLoadingCoupons: false, // 添加优惠券加载状态
    gradients: [ // 固定的渐变色数组
      'linear-gradient(135deg, #ff6b6b, #ff9f9f)',
      'linear-gradient(135deg, #4facfe, #00f2fe)',
      'linear-gradient(135deg, #43e97b, #38f9d7)',
      'linear-gradient(135deg, #fa709a, #fee140)'
    ],
    statusIcons: {
      received: '../../images/icons/received.png',
      exhausted: '../../images/icons/exhausted.png'
    }
  },

  onLoad() {
    // 只加载必要的数据
    this.fetchBanners();
    this.startNoticeInterval();
    
    // 延迟加载优惠券
    setTimeout(() => {
      this.fetchCoupons();
    }, 500);
    
    // 延迟加载用户数据
    const app = getApp();
    if (app.globalData && !app.globalData.isBalanceLoaded) {
      setTimeout(() => {
        app.ensureUserDataLoaded().then(userInfo => {
          console.log('用户数据已更新');
        }).catch(err => {
          console.error('获取用户数据失败', err);
        });
      }, 3000); // 延迟3秒后加载用户数据
    }
  },

  onShow() {
    // 避免频繁刷新，只在必要时更新数据
    const lastUpdate = this.data.lastBannerUpdate;
    const currentTime = new Date().getTime();
    
    // 如果上次更新是超过30分钟前，才重新获取数据
    if (!lastUpdate || (currentTime - lastUpdate > 30 * 60 * 1000)) {
      this.fetchBanners(false);
      this.fetchCoupons(false);
    }
  },

  // 优化下拉刷新处理函数
  async onPullDownRefresh() {
    if (this.data.isRefreshing) {
      return;
    }

    this.setData({ isRefreshing: true });
    
    try {
      // 使用Promise.all并行执行刷新操作
      await Promise.all([
        this.fetchBanners(true),
        this.fetchCoupons(true)
      ]);

      wx.showToast({
        title: '刷新成功',
        icon: 'success',
        duration: 1000
      });
    } catch (error) {
      console.error('刷新失败:', error);
    } finally {
      this.setData({ isRefreshing: false });
      wx.stopPullDownRefresh();
    }
  },

  onHide() {
    // 清除定时器
    if (this.noticeTimer) {
      clearInterval(this.noticeTimer);
    }
  },

  onUnload() {
    // 清除定时器
    if (this.noticeTimer) {
      clearInterval(this.noticeTimer);
    }
  },

  // 获取轮播图数据
  async fetchBanners(forceRefresh = false) {
    // 检查缓存
    const cacheKey = 'home_banners_cache';
    const cachedData = wx.getStorageSync(cacheKey);
    const currentTime = new Date().getTime();
    
    // 简化缓存判断逻辑
    if (!forceRefresh && cachedData) {
      try {
        const { data, timestamp } = JSON.parse(cachedData);
        if (currentTime - timestamp < this.data.cacheExpiration.banners) {
          console.log('使用轮播图缓存数据');
          this.setData({ banners: data });
          return Promise.resolve();
        }
      } catch (e) {
        console.error('解析轮播图缓存数据失败:', e);
      }
    }
    
    try {
      // 只在非刷新状态下显示加载中
      if (!this.data.isRefreshing) {
        wx.showLoading({ title: '加载中' });
      }

      const res = await wx.cloud.callFunction({
        name: 'banner',
        data: { action: 'list' }
      });

      if (!this.data.isRefreshing) {
        wx.hideLoading();
      }

      // 简化数据处理逻辑
      if (res.result && res.result.data && Array.isArray(res.result.data) && res.result.data.length > 0) {
        // 过滤并排序轮播图
        const validBanners = res.result.data
          .filter(banner => banner && banner.imageUrl && typeof banner.imageUrl === 'string')
          .sort((a, b) => a.order - b.order);
        
        if (validBanners.length > 0) {
          this.setData({
            banners: validBanners,
            lastBannerUpdate: currentTime
          });
          
          // 保存到缓存
          wx.setStorageSync(cacheKey, JSON.stringify({
            data: validBanners,
            timestamp: currentTime
          }));
          return Promise.resolve();
        }
      }
      
      // 无有效数据时显示默认banner
      return this.showDefaultBanner();
    } catch (err) {
      console.error('获取轮播图失败', err);
      
      // 错误时尝试使用缓存
      if (cachedData) {
        try {
          const { data } = JSON.parse(cachedData);
          if (data && data.length > 0) {
            this.setData({ banners: data });
            return Promise.resolve();
          }
        } catch (e) {}
      }
      
      return this.showDefaultBanner();
    }
  },

  // 简化显示默认banner的方法
  async showDefaultBanner() {
    this.setData({
      banners: [{
        _id: 'default',
        imageUrl: this.data.defaultBannerImage
      }]
    });
    return Promise.resolve();
  },

  // 简化图片错误处理
  handleImageError(e) {
    const index = e.currentTarget.dataset.index;
    const banners = [...this.data.banners];
    
    // 如果只有一张图片就显示默认图片
    if (banners.length <= 1) {
      return this.showDefaultBanner();
    }
    
    // 否则移除失败的图片
    banners.splice(index, 1);
    this.setData({ banners });
  },

  // 启动公告轮换
  startNoticeInterval() {
    // 设置初始公告
    this.setData({
      currentNotice: this.data.notices[0]
    });

    // 清除可能存在的旧定时器
    if (this.noticeTimer) {
      clearInterval(this.noticeTimer);
    }

    // 设置定时器，每5秒切换一次公告
    this.noticeTimer = setInterval(() => {
      const nextIndex = (this.data.noticeIndex + 1) % this.data.notices.length;
      this.setData({
        currentNotice: this.data.notices[nextIndex],
        noticeIndex: nextIndex
      });
    }, 5000);
  },

  // 页面导航
  navigateTo(e) {
    const url = e.currentTarget.dataset.url;
    const deliveryType = e.currentTarget.dataset.type;

    if (deliveryType) {
      // 将配送方式存储到本地，供结算页面使用
      wx.setStorageSync('selected_delivery_type', deliveryType);
    }

    // 检查 url 是否存在
    if (!url) {
      console.error('导航URL未定义');
      return;
    }

    // 判断是否是 tabBar 页面
    if (url === '/pages/categories/categories') {
      wx.switchTab({
        url: url,
        fail: (err) => {
          console.error('切换Tab失败:', err);
          wx.showToast({
            title: '页面跳转失败',
            icon: 'none'
          });
        }
      });
    } else {
      wx.navigateTo({
        url: url,
        fail: (err) => {
          console.error('导航失败:', err);
          wx.showToast({
            title: '页面跳转失败',
            icon: 'none'
          });
        }
      });
    }
  },

  // 获取优惠券数据
  async fetchCoupons(forceRefresh = false) {
    if (this.data.isLoadingCoupons && !forceRefresh) {
      return;
    }

    // 检查缓存
    const cacheKey = 'home_coupons_cache';
    const cachedData = wx.getStorageSync(cacheKey);
    const currentTime = new Date().getTime();
    
    if (!forceRefresh && cachedData) {
      try {
        const { data, timestamp } = JSON.parse(cachedData);
        if (currentTime - timestamp < this.data.cacheExpiration.coupons) {
          console.log('使用优惠券缓存数据');
          const sortedCoupons = this.processCoupons(data);
          this.setData({
            coupons: sortedCoupons,
            isLoadingCoupons: false
          });
          return;
        }
      } catch (e) {
        console.error('解析优惠券缓存数据失败:', e);
      }
    }

    this.setData({ isLoadingCoupons: true });
    
    try {
      const statusResult = await wx.cloud.callFunction({
        name: 'couponStatus',
        data: { action: 'getCouponStatus' }
      });

      if (statusResult?.result?.code === 0 && Array.isArray(statusResult.result.data)) {
        // 格式化并排序优惠券数据
        const formattedCoupons = this.formatCoupons(statusResult.result.data);
        const sortedCoupons = this.processCoupons(formattedCoupons);
        
        // 保存到缓存
        wx.setStorageSync(cacheKey, JSON.stringify({
          data: sortedCoupons,
          timestamp: currentTime
        }));

        this.setData({
          coupons: sortedCoupons,
          isLoadingCoupons: false
        });
      } else {
        throw new Error(statusResult?.result?.message || '获取优惠券失败');
      }
    } catch (error) {
      console.error('获取优惠券失败', error);
      // 尝试使用过期缓存
      if (cachedData) {
        try {
          const { data } = JSON.parse(cachedData);
          const sortedCoupons = this.processCoupons(data);
          this.setData({
            coupons: sortedCoupons,
            isLoadingCoupons: false
          });
          return;
        } catch (e) {}
      }
      
      this.setData({
        coupons: [],
        isLoadingCoupons: false
      });
    }
  },

  // 修改formatCoupons方法，确保与原始代码逻辑一致
  formatCoupons(couponsData) {
    return couponsData.map((coupon, index) => {
      if (!coupon || !coupon._id) return null;

      // 格式化日期
      const formatDate = (dateStr) => {
        if (!dateStr) return '';
        try {
          const date = new Date(dateStr);
          return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        } catch (e) {
          return dateStr;
        }
      };

      return {
        id: coupon._id,
        amount: Number(coupon.value) || 0,
        name: coupon.name || '未命名优惠券',
        description: coupon.description || '',
        condition: `满${coupon.minPurchase || 0}可用`,
        validDate: `${formatDate(coupon.validFrom)} 至 ${formatDate(coupon.validTo)}`,
        createTime: formatDate(coupon.createTime),  // 恢复这些可能被使用的属性
        updateTime: formatDate(coupon.updateTime),
        color: this.data.gradients[index % this.data.gradients.length],
        isReceived: !!coupon.isReceived,
        isExhausted: !!coupon.isExhausted,
        remainingQuantity: coupon.remainingQuantity || 0,
        totalQuantity: coupon.totalQuantity || 0,  // 恢复这个属性
        status: coupon.status  // 恢复这个属性
      };
    }).filter(coupon => coupon !== null);
  },

  // 清除优惠券缓存
  clearCouponCache() {
    wx.removeStorageSync('home_coupons_cache');
  },

  // 修改领取优惠券方法，在成功领取后清除缓存
  async getCoupon(e) {
    // 基本参数验证保持不变
    const couponId = e.currentTarget.dataset.id;
    const couponIndex = e.currentTarget.dataset.index;
    
    if (!couponId || typeof couponIndex === 'undefined') {
      console.error('领取优惠券参数错误:', e.currentTarget.dataset);
      wx.showToast({
        title: '参数错误',
        icon: 'none'
      });
      return;
    }

    const coupon = this.data.coupons[couponIndex];
    if (!coupon) {
      console.error('未找到对应的优惠券:', couponIndex);
      wx.showToast({
        title: '优惠券不存在',
        icon: 'none'
      });
      return;
    }

    // 检查优惠券状态
    if (coupon.isReceived) {
      wx.showToast({
        title: '您已领取过此优惠券',
        icon: 'none'
      });
      return;
    }

    if (coupon.isExhausted) {
      wx.showToast({
        title: '优惠券已领完',
        icon: 'none'
      });
      return;
    }
    
    wx.showLoading({
      title: '领取中',
    });

    try {
      // 调用云函数领取优惠券
      const result = await wx.cloud.callFunction({
        name: 'couponStatus',
        data: {
          action: 'receiveCoupon',
          couponId
        }
      });

      wx.hideLoading();

      if (result?.result?.code === 0) {
        // 优化：立即更新本地状态，减少不必要的API调用
        const coupons = [...this.data.coupons];
        coupons[couponIndex] = {
          ...coupon,
          isReceived: true,
          remainingQuantity: Math.max(0, coupon.remainingQuantity - 1),
          isExhausted: coupon.remainingQuantity <= 1
        };

        this.setData({ coupons });
        
        // 清除缓存
        this.clearCouponCache();

        wx.showToast({
          title: '领取成功',
          icon: 'success'
        });
        
        // 减少页面刷新频率，只更新缓存，不强制刷新页面
        setTimeout(() => {
          this.clearCouponCache(); // 确保缓存被清除
        }, 1000);
      } else {
        wx.showToast({
          title: result?.result?.message || '领取失败',
          icon: 'none'
        });
      }
    } catch (error) {
      console.error('领取优惠券失败:', error);
      wx.hideLoading();
      wx.showToast({
        title: '网络异常，请稍后再试',
        icon: 'none'
      });
    }
  },

  // 添加一个通用的点击反馈方法
  handleTap(e) {
    // 获取点击的元素类型
    const type = e.currentTarget.dataset.type || '区域';
    
    console.log(`用户点击了${type}`);
    
    // 提供简单的视觉反馈
    wx.vibrateShort({
      type: 'light' // 轻微震动反馈
    });
  },

  // 添加轮播图切换事件，仅作为状态记录
  handleBannerChange(e) {
    const current = e.detail.current;
    console.log('轮播图切换到:', current);
    
    // 可以在这里添加逻辑来记录用户查看了哪些轮播图
    // 但不触发任何页面跳转
  },

  // 在获取优惠券数据后，对数据进行排序
  processCoupons(coupons) {
    // 对优惠券进行排序：未领取的排在前面，已领取和已领完的排在后面
    return coupons.sort((a, b) => {
      // 如果 a 未领取且未领完，而 b 已领取或已领完，则 a 排在前面
      if (!a.isReceived && !a.isExhausted && (b.isReceived || b.isExhausted)) {
        return -1;
      }
      // 如果 b 未领取且未领完，而 a 已领取或已领完，则 b 排在前面
      if (!b.isReceived && !b.isExhausted && (a.isReceived || a.isExhausted)) {
        return 1;
      }
      return 0;
    });
  },
})