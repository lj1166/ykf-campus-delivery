Page({
  data: {
    // 销售额数据
    salesData: {
      today: 0,
      month: 0,
      trend: [] // 销售额趋势数据
    },
    // 订单数据
    orderData: {
      today: 0,
      month: 0,
      todayPending: 0,
      todayDelivering: 0,
      trend: [] // 订单数量趋势数据
    }
  },

  onLoad() {
    // 检查登录状态
    const adminAccount = wx.getStorageSync('adminAccount');
    if (!adminAccount) {
      wx.redirectTo({
        url: '../login/login'
      });
      return;
    }
    
    // 初始化数据
    this.loadStatisticsData();
  },

  // 加载统计数据
  loadStatisticsData() {
    wx.showLoading({
      title: '加载中...'
    });
    
    console.log('开始调用statistics云函数');
    wx.cloud.callFunction({
      name: 'statistics'
    })
    .then(res => {
      console.log('云函数调用成功，返回数据：', res);
      if (res.result.success) {
        console.log('数据解析成功，salesData:', res.result.data.salesData);
        console.log('数据解析成功，orderData:', res.result.data.orderData);
        
        this.setData({
          salesData: res.result.data.salesData,
          orderData: res.result.data.orderData
        });
      } else {
        console.error('云函数返回失败状态：', res.result);
        wx.showToast({
          title: '获取数据失败',
          icon: 'none'
        });
      }
    })
    .catch(err => {
      console.error('云函数调用失败，错误信息：', err);
      wx.showToast({
        title: '获取数据失败',
        icon: 'none'
      });
      console.error('获取统计数据失败：', err);
    })
    .finally(() => {
      wx.hideLoading();
    });
  },

  onPullDownRefresh() {
    // 下拉刷新
    this.loadStatisticsData();
    wx.stopPullDownRefresh();
  }
});