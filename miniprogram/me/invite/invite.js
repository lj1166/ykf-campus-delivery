const app = getApp();

Page({
  data: {
    inviteCode: '',
    hasInviteCode: false,
    exchangeCode: '',
    hasExchanged: false,
    invitePoints: 50, // 邀请奖励积分
    exchangePoints: 30, // 兑换奖励积分
    inviteCount: 0, // 已邀请人数
    totalPoints: 0, // 累计获得积分
    isFirstLoad: true, // 标记是否是首次加载
    cacheExpiration: 12 * 60 * 60 * 1000 // 邀请状态缓存12小时
  },

  onLoad: function() {
    console.log('invite page onLoad');
    this.checkInviteStatus();
    this.setData({ isFirstLoad: false });
  },

  onShow: function() {
    console.log('invite page onShow');
    // 只有非首次加载时才在onShow中调用checkInviteStatus
    if (!this.data.isFirstLoad) {
      this.checkInviteStatus(false);
    }
  },

  onReady: function() {
    console.log('invite page onReady');
  },

  // 检查邀请状态
  checkInviteStatus: function(forceRefresh = false) {
    console.log('checking invite status, forceRefresh:', forceRefresh);
    
    // 检查缓存
    const cacheKey = 'invite_status_cache';
    const cachedData = wx.getStorageSync(cacheKey);
    const currentTime = new Date().getTime();
    
    if (!forceRefresh && cachedData) {
      try {
        const { data, timestamp } = JSON.parse(cachedData);
        // 如果缓存未过期，直接使用
        if (timestamp && (currentTime - timestamp < this.data.cacheExpiration)) {
          console.log('使用邀请状态缓存数据');
          this.setData({
            inviteCode: data.inviteCode,
            hasInviteCode: data.hasInviteCode,
            hasExchanged: data.hasExchanged,
            inviteCount: data.inviteCount,
            totalPoints: data.totalPoints
          });
          return;
        }
      } catch (e) {
        console.error('解析邀请状态缓存数据失败:', e);
      }
    }
    
    // 缓存过期或不存在，从服务器获取
    wx.showLoading({
      title: '加载中...'
    });

    // 调用云函数获取邀请状态
    wx.cloud.callFunction({
      name: 'getInviteStatus'
    }).then(res => {
      console.log('获取邀请状态结果:', res);
      wx.hideLoading();
      
      const result = res.result;
      if (result.success) {
        const inviteData = {
          inviteCode: result.data.inviteCode,
          hasInviteCode: result.data.hasInviteCode,
          hasExchanged: result.data.hasExchanged,
          inviteCount: result.data.inviteCount,
          totalPoints: result.data.totalPoints
        };
        
        this.setData(inviteData);
        
        // 保存到缓存
        wx.setStorageSync(cacheKey, JSON.stringify({
          data: inviteData,
          timestamp: currentTime
        }));
      } else {
        console.error('获取邀请状态失败:', result.error);
        wx.showToast({
          title: '获取数据失败',
          icon: 'none'
        });
        
        // 如果请求失败但有缓存，尝试使用过期的缓存
        if (cachedData) {
          try {
            const { data } = JSON.parse(cachedData);
            console.log('请求失败，使用过期的邀请状态缓存');
            this.setData({
              inviteCode: data.inviteCode,
              hasInviteCode: data.hasInviteCode,
              hasExchanged: data.hasExchanged,
              inviteCount: data.inviteCount,
              totalPoints: data.totalPoints
            });
          } catch (e) {
            console.error('解析过期邀请状态缓存失败:', e);
          }
        }
      }
    }).catch(err => {
      console.error('调用云函数失败:', err);
      wx.hideLoading();
      wx.showToast({
        title: '网络错误，请重试',
        icon: 'error'
      });
      
      // 如果请求失败但有缓存，尝试使用过期的缓存
      if (cachedData) {
        try {
          const { data } = JSON.parse(cachedData);
          console.log('请求失败，使用过期的邀请状态缓存');
          this.setData({
            inviteCode: data.inviteCode,
            hasInviteCode: data.hasInviteCode,
            hasExchanged: data.hasExchanged,
            inviteCount: data.inviteCount,
            totalPoints: data.totalPoints
          });
        } catch (e) {
          console.error('解析过期邀请状态缓存失败:', e);
        }
      }
    });
  },

  // 兑换码输入
  onExchangeInput: function(e) {
    this.setData({
      exchangeCode: e.detail
    });
  },

  // 兑换邀请码
  exchangeInviteCode: function() {
    console.log('开始兑换邀请码流程');
    
    // 去除可能的空格
    const trimmedCode = this.data.exchangeCode.trim();
    console.log('原始输入的邀请码:', this.data.exchangeCode);
    console.log('处理后的邀请码:', trimmedCode);
    
    if (!trimmedCode) {
      wx.showToast({
        title: '请输入邀请码',
        icon: 'none'
      });
      return;
    }

    wx.showLoading({
      title: '兑换中...'
    });

    // 调用云函数处理邀请码兑换
    wx.cloud.callFunction({
      name: 'exchangeInviteCode',
      data: {
        inviteCode: trimmedCode,
        exchangePoints: this.data.exchangePoints,
        invitePoints: this.data.invitePoints
      }
    }).then(res => {
      console.log('云函数调用结果:', res);
      const result = res.result;
      
      wx.hideLoading();
      
      if (result.success) {
        wx.showToast({
          title: result.message,
          icon: 'success'
        });
        this.setData({
          hasExchanged: true
        });
        // 强制刷新邀请状态
        this.checkInviteStatus(true); 
      } else {
        wx.showToast({
          title: result.message,
          icon: 'none'
        });
        console.error('兑换失败:', result.error);
        
        // 如果是调试环境，显示更详细的错误信息
        if (result.detail) {
          console.error('详细错误:', result.detail);
        }
      }
    }).catch(err => {
      console.error('调用云函数失败:', err);
      wx.hideLoading();
      wx.showToast({
        title: '网络错误，请重试',
        icon: 'error'
      });
    });
  },

  // 获取邀请码
  getInviteCode: function() {
    wx.showLoading({
      title: '获取中...'
    });
    
    // 调用云函数生成邀请码
    wx.cloud.callFunction({
      name: 'generateInviteCode'
    }).then(res => {
      console.log('生成邀请码结果:', res);
      wx.hideLoading();
      
      const result = res.result;
      if (result.success) {
        this.setData({
          inviteCode: result.inviteCode,
          hasInviteCode: true
        });
        
        wx.showToast({
          title: '获取成功',
          icon: 'success'
        });
        
        // 强制刷新邀请状态缓存
        const cacheKey = 'invite_status_cache';
        const cachedData = wx.getStorageSync(cacheKey);
        if (cachedData) {
          try {
            const { data, timestamp } = JSON.parse(cachedData);
            data.inviteCode = result.inviteCode;
            data.hasInviteCode = true;
            wx.setStorageSync(cacheKey, JSON.stringify({
              data: data,
              timestamp: timestamp
            }));
          } catch (e) {
            console.error('更新邀请状态缓存失败:', e);
          }
        }
      } else {
        console.error('获取邀请码失败:', result.error);
        wx.showToast({
          title: result.message,
          icon: 'none'
        });
      }
    }).catch(err => {
      console.error('调用云函数失败:', err);
      wx.hideLoading();
      wx.showToast({
        title: '网络错误，请重试',
        icon: 'error'
      });
    });
  },
  
  copyInviteCode: function() {
    wx.setClipboardData({
      data: this.data.inviteCode,
      success: function() {
        wx.showToast({
          title: '邀请码已复制',
          icon: 'success'
        })
      }
    })
  }
})