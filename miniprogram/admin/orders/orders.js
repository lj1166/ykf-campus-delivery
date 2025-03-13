import Dialog from '@vant/weapp/dialog/dialog';

Page({
  data: {
    activeTab: 'pending', // 标签页：pending(待配送), delivering(配送中), completed(已完成)
    pendingOrders: [],    // 待配送订单
    deliveringOrders: [], // 配送中订单
    completedOrders: [],  // 已完成订单
    loading: false,       // 加载状态
    showDetailPopup: false,
    currentOrder: null,
    
    // 缓存配置
    pendingOrdersCacheKey: 'pendingOrders',
    completedOrdersCacheKey: 'completedOrders',
    pendingOrdersCacheExpiration: 2 * 60 * 60 * 1000, // 2小时
    completedOrdersCacheExpiration: 15 * 24 * 60 * 60 * 1000, // 15天
    
    // 新增原始订单数据存储
    originalPendingOrders: [], // 存储原始的待配送订单数据
    
    // 数据加载相关
    lastLoadTime: {
      pending: 0,
      delivering: 0,
      completed: 0
    },
    backgroundRefreshInterval: 2 * 60 * 1000, // 后台自动刷新间隔：2分钟
    refreshThreshold: 5 * 60 * 1000, // 刷新阈值，默认5分钟
    isPullDownRefreshing: false, // 是否正在下拉刷新
    
    // 时间选择相关
    showStartTimePicker: false,
    showEndTimePicker: false,
    startDate: new Date().setHours(0, 0, 0, 0), // 设置为今天开始
    endDate: new Date(Date.now() + 2 * 60 * 60 * 1000).getTime(), // 默认当前时间加2小时
    minDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).getTime(), // 前两天
    maxDate: new Date().getTime() + 15 * 24 * 60 * 60 * 1000, // 15天后
    startTimeText: '开始时间', // 显示的开始时间文本
    endTimeText: '结束时间',   // 显示的结束时间文本
    
    // 已完成订单时间选择相关
    showCompletedStartTimePicker: false,
    showCompletedEndTimePicker: false,
    completedStartDate: new Date().setHours(0, 0, 0, 0), // 设置为今天开始
    completedEndDate: new Date().setHours(23, 59, 59, 999), // 设置为今天结束
    completedStartTimeText: '开始时间',
    completedEndTimeText: '结束时间',
    completedMinDate: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).getTime(), // 15天前
    completedMaxDate: new Date().getTime(), // 当前时间
    
    // 筛选相关
    showMethodPicker: false,
    showAddressSort: false,
    methodColumns: ['全部', '外卖', '自提'],
    sortColumns: ['升序', '降序'],
    methodFilter: null,
    addressSort: null,
    
    // 时间选择器的格式化函数
    formatter(type, value) {
      if (type === 'year') {
        return `${value}年`;
      }
      if (type === 'month') {
        return `${value}月`;
      }
      if (type === 'day') {
        const today = new Date();
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);
        
        const date = new Date(value);
        if (date.toDateString() === today.toDateString()) {
          return '今天';
        }
        if (date.toDateString() === tomorrow.toDateString()) {
          return '明天';
        }
        return `${value}日`;
      }
      if (type === 'hour') {
        return `${value}时`;
      }
      if (type === 'minute') {
        return `${value}分`;
      }
      return value;
    }
  },

  onLoad(options) {
    // 从缓存加载数据
    const loadedFromCache = this.loadFromCache();
    
    // 启动后台自动刷新
    this.startBackgroundRefresh();

    // 如果当前是待配送标签页，立即加载最新数据
    if (this.data.activeTab === 'pending') {
      this.loadPendingOrders(true);
    }
  },

  onUnload() {
    // 清除后台自动刷新定时器
    if (this.backgroundRefreshTimer) {
      clearInterval(this.backgroundRefreshTimer);
    }
  },

  // 从缓存加载数据
  loadFromCache() {
    try {
      // 加载待配送订单缓存
      const pendingCache = wx.getStorageSync(this.data.pendingOrdersCacheKey);
      if (pendingCache) {
        const { data, timestamp } = JSON.parse(pendingCache);
        const now = Date.now();
        // 检查缓存是否在2小时有效期内
        if (now - timestamp < this.data.pendingOrdersCacheExpiration) {
          this.setData({
            pendingOrders: data,
            originalPendingOrders: data,
            'lastLoadTime.pending': timestamp
          });
          console.log('从缓存加载待配送订单，缓存时间:', new Date(timestamp).toLocaleString());
          return true;
        } else {
          console.log('待配送订单缓存已过期');
          wx.removeStorageSync(this.data.pendingOrdersCacheKey);
        }
      }

      // 加载已完成订单缓存
      const completedCache = wx.getStorageSync(this.data.completedOrdersCacheKey);
      if (completedCache) {
        const { data, timestamp } = JSON.parse(completedCache);
        const now = Date.now();
        // 检查缓存是否在15天有效期内
        if (now - timestamp < this.data.completedOrdersCacheExpiration) {
          this.setData({
            completedOrders: data,
            'lastLoadTime.completed': timestamp
          });
          console.log('从缓存加载已完成订单，缓存时间:', new Date(timestamp).toLocaleString());
          return true;
        } else {
          console.log('已完成订单缓存已过期');
          wx.removeStorageSync(this.data.completedOrdersCacheKey);
        }
      }
      return false;
    } catch (error) {
      console.error('加载缓存失败:', error);
      return false;
    }
  },

  // 保存数据到缓存
  saveToCache(type, data) {
    try {
      const cacheData = {
        data,
        timestamp: Date.now()
      };

      if (type === 'pending') {
        console.log('保存待配送订单到缓存，数量:', data.length);
        wx.setStorageSync(this.data.pendingOrdersCacheKey, JSON.stringify(cacheData));
      } else if (type === 'completed') {
        console.log('保存已完成订单到缓存，数量:', data.length);
        wx.setStorageSync(this.data.completedOrdersCacheKey, JSON.stringify(cacheData));
      }
    } catch (error) {
      console.error('保存缓存失败:', error);
    }
  },

  // 启动后台自动刷新
  startBackgroundRefresh() {
    // 清除可能存在的旧定时器
    if (this.backgroundRefreshTimer) {
      clearInterval(this.backgroundRefreshTimer);
    }

    // 设置新的定时器
    this.backgroundRefreshTimer = setInterval(() => {
      const { activeTab } = this.data;
      
      // 根据当前标签页决定刷新哪类数据
      switch (activeTab) {
        case 'pending':
          this.loadPendingOrders(true);
          break;
        case 'delivering':
          this.loadDeliveringOrders(true);
          break;
        case 'completed':
          this.loadCompletedOrders(true);
          break;
      }
    }, this.data.backgroundRefreshInterval);
  },

  // 启用页面下拉刷新
  async onPullDownRefresh() {
    this.setData({ isPullDownRefreshing: true });
    
    try {
      const activeTab = this.data.activeTab;
      if (activeTab === 'pending') {
        await this.loadPendingOrders(true);
      } else if (activeTab === 'delivering') {
        await this.loadDeliveringOrders(true);
        // 清除已完成的订单
        const updatedOrders = this.data.deliveringOrders.filter(order => order.status !== 'completed');
        this.setData({
          deliveringOrders: updatedOrders
        });
      } else if (activeTab === 'completed') {
        await this.loadCompletedOrders(true);
      }
    } catch (error) {
      console.error('Pull down refresh failed:', error);
    } finally {
      // 停止下拉刷新动画
      wx.stopPullDownRefresh();
      this.setData({ isPullDownRefreshing: false });
    }
  },

  // 加载待配送订单
  loadPendingOrders(forceRefresh = false) {
    // 检查是否需要刷新数据
    const now = Date.now();
    if (!forceRefresh && 
        this.data.pendingOrders.length > 0 && 
        (now - this.data.lastLoadTime.pending < this.data.pendingOrdersCacheExpiration)) {
      console.log('使用缓存的待配送订单数据，上次加载时间:', new Date(this.data.lastLoadTime.pending).toLocaleString());
      return;
    }
    
    // 设置加载状态
    this.setData({ loading: !this.data.isPullDownRefreshing });
    
    // 准备请求参数
    const requestData = {
      startTime: this.data.startDate,
      endTime: this.data.endDate,
      status: false
    };
    
    // 调用云函数获取订单数据
    wx.cloud.callFunction({
      name: 'getOrders',
      data: requestData,
      success: (res) => {
        if (res.result && res.result.success) {
          let orders = res.result.data || [];
          
          // 处理订单数据
          const processedOrders = this.processOrderData(orders);
          
          // 更新数据和缓存
          this.setData({
            originalPendingOrders: processedOrders,
            pendingOrders: processedOrders,
            'lastLoadTime.pending': now
          });
          
          // 保存到缓存
          this.saveToCache('pending', processedOrders);
          console.log('已更新待配送订单缓存，当前时间:', new Date(now).toLocaleString());
        } else {
          wx.showToast({
            title: res.result?.message || '获取订单失败',
            icon: 'none'
          });
        }
      },
      fail: (err) => {
        console.error('调用云函数失败:', err);
        wx.showToast({
          title: '网络错误，请重试',
          icon: 'none'
        });
      },
      complete: () => {
        this.setData({ loading: false });
      }
    });
  },

  // 应用配送方式筛选
  applyMethodFilter() {
    const { methodFilter, originalPendingOrders, addressSort } = this.data;
    
    // 首先应用配送方式筛选
    let filteredOrders = methodFilter 
      ? originalPendingOrders.filter(order => order.deliveryMethod === methodFilter)
      : [...originalPendingOrders];
    
    // 然后应用地址排序
    if (addressSort) {
      filteredOrders.sort((a, b) => {
        const buildingA = parseInt(a.address.building) || 0;
        const buildingB = parseInt(b.address.building) || 0;
        return addressSort === '升序' ? buildingA - buildingB : buildingB - buildingA;
      });
    }
    
    // 更新显示的订单列表
    this.setData({
      pendingOrders: filteredOrders
    });
  },

  // 加载配送中订单（不使用缓存）
  loadDeliveringOrders(forceRefresh = false) {
    // 设置加载状态
    this.setData({ loading: !this.data.isPullDownRefreshing });
    
    // 准备请求参数
    const requestData = {
      status: true
    };
    
    // 调用云函数获取订单数据
    wx.cloud.callFunction({
      name: 'getOrders',
      data: requestData,
      success: (res) => {
        if (res.result && res.result.success) {
          let orders = res.result.data || [];
          
          // 处理订单数据
          const processedOrders = this.processOrderData(orders);
          
          // 更新数据
          this.setData({
            deliveringOrders: processedOrders,
            'lastLoadTime.delivering': Date.now()
          });
        } else {
          wx.showToast({
            title: res.result?.message || '获取订单失败',
            icon: 'none'
          });
        }
      },
      fail: (err) => {
        console.error('调用云函数失败:', err);
        wx.showToast({
          title: '网络错误，请重试',
          icon: 'none'
        });
      },
      complete: () => {
        this.setData({ loading: false });
      }
    });
  },

  // 切换标签页
  onTabChange(event) {
    const newTab = event.detail.name;
    
    // 如果切换到已完成标签页，设置默认时间范围为今天
    if (newTab === 'completed') {
      const today = new Date();
      this.setData({
        completedStartDate: today.setHours(0, 0, 0, 0),
        completedEndDate: today.setHours(23, 59, 59, 999),
        completedStartTimeText: this.formatTimeText(new Date(today.setHours(0, 0, 0, 0))),
        completedEndTimeText: this.formatTimeText(new Date(today.setHours(23, 59, 59, 999)))
      });
    }
    
    this.setData({ activeTab: newTab });
    
    // 根据标签页加载相应数据
    if (newTab === 'pending') {
      this.loadPendingOrders();
    } else if (newTab === 'delivering') {
      this.loadDeliveringOrders();
    } else if (newTab === 'completed') {
      this.loadCompletedOrders(true);
    }
  },

  // 显示订单详情
  showOrderDetail(event) {
    const order = event.currentTarget.dataset.order;
    console.log('订单详情数据:', order); // 添加日志
    
    // 设置订单状态文本
    let statusText = '';
    if (order.status === false || order.status === undefined) {
      statusText = '待配送';
    } else if (order.status === true) {
      statusText = '配送中';
    } else if (order.status === 'completed') {
      statusText = '已完成';
    }
    
    // 确保时间格式化
    const currentOrder = {
      ...order,
      statusText,
      // 使用formatTimeText函数格式化时间
      createTimeFormatted: this.formatTimeText(order.createTime),
      deliveryTimeFormatted: this.formatTimeText(order.deliveryTime),
      updateTimeFormatted: order.updateTime ? this.formatTimeText(order.updateTime) : ''
    };
    
    console.log('处理后的订单详情数据:', currentOrder); // 添加日志
    
    this.setData({
      showDetailPopup: true,
      currentOrder: currentOrder
    });
  },

  // 关闭详情弹窗
  closeDetailPopup() {
    this.setData({
      showDetailPopup: false,
      currentOrder: null
    });
  },

  // 显示开始时间选择器
  showStartTimePicker() {
    this.setData({
      showStartTimePicker: true
    });
  },

  // 关闭开始时间选择器
  onStartTimePickerClose() {
    this.setData({
      showStartTimePicker: false
    });
  },

  // 确认开始时间选择
  onStartTimePickerConfirm(event) {
    const startDate = event.detail;
    if (startDate > this.data.endDate) {
      wx.showToast({
        title: '开始时间不能晚于结束时间',
        icon: 'none'
      });
      return;
    }
    
    this.setData({
      startDate,
      showStartTimePicker: false,
      startTimeText: this.formatTimeText(startDate)
    }, () => {
      // 强制刷新待配送订单
      if (this.data.activeTab === 'pending') {
        this.loadPendingOrders(true);
      }
    });
  },

  // 显示结束时间选择器
  showEndTimePicker() {
    this.setData({
      showEndTimePicker: true
    });
  },

  // 关闭结束时间选择器
  onEndTimePickerClose() {
    this.setData({
      showEndTimePicker: false
    });
  },

  // 确认结束时间选择
  onEndTimePickerConfirm(event) {
    const endDate = event.detail;
    if (endDate < this.data.startDate) {
      wx.showToast({
        title: '结束时间不能早于开始时间',
        icon: 'none'
      });
      return;
    }
    
    this.setData({
      endDate,
      showEndTimePicker: false,
      endTimeText: this.formatTimeText(endDate)
    }, () => {
      // 强制刷新待配送订单
      if (this.data.activeTab === 'pending') {
        this.loadPendingOrders(true);
      }
    });
  },

  // 配送方式选择器相关方法
  showMethodPicker() {
    this.setData({
      showMethodPicker: true
    });
  },

  onMethodPickerClose() {
    this.setData({
      showMethodPicker: false
    });
  },

  onMethodPickerConfirm(event) {
    const method = event.detail.value;
    console.log('选择的配送方式:', method);
    
    this.setData({
      methodFilter: method === '全部' ? null : method,
      showMethodPicker: false
    }, () => {
      // 在设置完 methodFilter 后应用筛选
      this.applyMethodFilter();
    });
  },

  // 地址排序选择器相关方法
  showAddressSort() {
    this.setData({ showAddressSort: true });
  },

  onAddressSortClose() {
    this.setData({ showAddressSort: false });
  },

  onAddressSortConfirm(event) {
    const sort = event.detail.value;
    this.setData({
      addressSort: sort,
      showAddressSort: false
    }, () => {
      // 在设置完排序方式后应用筛选
      this.applyMethodFilter();
    });
  },

  // 格式化时间文本显示
  formatTimeText(timestamp) {
    const date = new Date(timestamp);
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    
    let dateText = '';
    if (date.toDateString() === today.toDateString()) {
      dateText = '今天';
    } else if (date.toDateString() === tomorrow.toDateString()) {
      dateText = '明天';
    } else {
      dateText = `${date.getMonth() + 1}/${date.getDate()}`;
    }
    
    const hours = date.getHours().toString().padStart(2, '0');
    const minutes = date.getMinutes().toString().padStart(2, '0');
    return `${dateText} ${hours}:${minutes}`;
  },

  // 开始配送
  async startDelivery(e) {
    const orderId = e.currentTarget.dataset.id;
    if (!orderId) return;

    // 立即更新UI状态
    const pendingOrders = this.data.pendingOrders.map(order => {
      if (order._id === orderId) {
        return { ...order, status: true };
      }
      return order;
    });
    
    const originalPendingOrders = this.data.originalPendingOrders.map(order => {
      if (order._id === orderId) {
        return { ...order, status: true };
      }
      return order;
    });

    this.setData({
      pendingOrders,
      originalPendingOrders
    });
    
    try {
      // 调用云函数更新订单状态
      const { result } = await wx.cloud.callFunction({
        name: 'updateOrderStatus',
        data: {
          orderId,
          status: true
        }
      });

      if (result.success) {
        wx.showToast({
          title: '已开始配送',
          icon: 'success',
          duration: 1000
        });
      } else {
        // 如果失败，回滚UI状态
        const rollbackOrders = this.data.pendingOrders.map(order => {
          if (order._id === orderId) {
            return { ...order, status: false };
          }
          return order;
        });
        
        const rollbackOriginalOrders = this.data.originalPendingOrders.map(order => {
          if (order._id === orderId) {
            return { ...order, status: false };
          }
          return order;
        });

        this.setData({
          pendingOrders: rollbackOrders,
          originalPendingOrders: rollbackOriginalOrders
        });
        
        throw new Error(result.message || '更新失败');
      }
    } catch (error) {
      console.error('开始配送失败:', error);
      wx.showToast({
        title: '操作失败',
        icon: 'error'
      });
    }
  },

  // 从详情弹窗开始配送
  async startDeliveryFromDetail() {
    if (!this.data.currentOrder) return;
    
    try {
      const orderId = this.data.currentOrder._id;
      
      // 立即更新当前订单状态
      const updatedOrder = { ...this.data.currentOrder, status: true, statusText: '配送中' };
      
      // 立即更新待配送列表中的订单状态
      const pendingOrders = this.data.pendingOrders.map(order => {
        if (order._id === updatedOrder._id) {
          return { ...order, status: true };
        }
        return order;
      });
      
      const originalPendingOrders = this.data.originalPendingOrders.map(order => {
        if (order._id === updatedOrder._id) {
          return { ...order, status: true };
        }
        return order;
      });
      
      this.setData({
        pendingOrders,
        originalPendingOrders,
        currentOrder: updatedOrder
      });

      // 调用云函数更新订单状态
      const { result } = await wx.cloud.callFunction({
        name: 'updateOrderStatus',
        data: {
          orderId: orderId,
          status: true
        }
      });

      if (result.success) {
        wx.showToast({
          title: '已开始配送',
          icon: 'success'
        });
      } else {
        // 如果失败，回滚UI状态
        const rollbackOrder = { ...this.data.currentOrder, status: false, statusText: '待配送' };
        const rollbackPendingOrders = this.data.pendingOrders.map(order => {
          if (order._id === orderId) {
            return { ...order, status: false };
          }
          return order;
        });
        
        const rollbackOriginalOrders = this.data.originalPendingOrders.map(order => {
          if (order._id === orderId) {
            return { ...order, status: false };
          }
          return order;
        });

        this.setData({
          pendingOrders: rollbackPendingOrders,
          originalPendingOrders: rollbackOriginalOrders,
          currentOrder: rollbackOrder
        });
        
        throw new Error(result.message || '更新失败');
      }
    } catch (error) {
      console.error('开始配送失败:', error);
      wx.showToast({
        title: '操作失败',
        icon: 'error'
      });
    }
  },

  // 显示已完成订单开始时间选择器
  showCompletedStartTimePicker() {
    this.setData({
      showCompletedStartTimePicker: true
    });
  },

  // 关闭已完成订单开始时间选择器
  onCompletedStartTimePickerClose() {
    this.setData({
      showCompletedStartTimePicker: false
    });
  },

  // 确认已完成订单开始时间选择
  onCompletedStartTimePickerConfirm(event) {
    const date = new Date(event.detail);
    const minDate = this.data.completedMinDate;
    const maxDate = this.data.completedMaxDate;
    
    // 检查选择的时间是否早于15天前
    if (date.getTime() < minDate) {
      wx.showToast({
        title: '开始时间不能早于15天前',
        icon: 'none'
      });
      return;
    }
    
    // 检查选择的时间是否晚于当前时间
    if (date.getTime() > maxDate) {
      wx.showToast({
        title: '开始时间不能晚于当前时间',
        icon: 'none'
      });
      return;
    }
    
    // 检查选择的时间是否晚于结束时间
    if (date.getTime() > this.data.completedEndDate) {
      wx.showToast({
        title: '开始时间不能晚于结束时间',
        icon: 'none'
      });
      return;
    }
    
    this.setData({
      completedStartDate: date.getTime(),
      completedStartTimeText: this.formatTimeText(date),
      showCompletedStartTimePicker: false
    });
    
    // 重新加载已完成订单
    this.loadCompletedOrders(true);
  },

  // 显示已完成订单结束时间选择器
  showCompletedEndTimePicker() {
    this.setData({
      showCompletedEndTimePicker: true
    });
  },

  // 关闭已完成订单结束时间选择器
  onCompletedEndTimePickerClose() {
    this.setData({
      showCompletedEndTimePicker: false
    });
  },

  // 确认已完成订单结束时间选择
  onCompletedEndTimePickerConfirm(event) {
    const date = new Date(event.detail);
    const minDate = this.data.completedMinDate;
    const maxDate = this.data.completedMaxDate;
    
    // 检查选择的时间是否早于15天前
    if (date.getTime() < minDate) {
      wx.showToast({
        title: '结束时间不能早于15天前',
        icon: 'none'
      });
      return;
    }
    
    // 检查选择的时间是否晚于当前时间
    if (date.getTime() > maxDate) {
      wx.showToast({
        title: '结束时间不能晚于当前时间',
        icon: 'none'
      });
      return;
    }
    
    // 检查选择的时间是否早于开始时间
    if (date.getTime() < this.data.completedStartDate) {
      wx.showToast({
        title: '结束时间不能早于开始时间',
        icon: 'none'
      });
      return;
    }
    
    this.setData({
      completedEndDate: date.getTime(),
      completedEndTimeText: this.formatTimeText(date),
      showCompletedEndTimePicker: false
    });
    
    // 重新加载已完成订单
    this.loadCompletedOrders(true);
  },

  // 加载已完成订单
  loadCompletedOrders(forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh && 
        this.data.completedOrders.length > 0 && 
        (now - this.data.lastLoadTime.completed < this.data.completedOrdersCacheExpiration)) {
      console.log('使用缓存的已完成订单数据，上次加载时间:', new Date(this.data.lastLoadTime.completed).toLocaleString());
      return;
    }
    
    // 设置加载状态
    this.setData({ loading: !this.data.isPullDownRefreshing });
    
    // 准备请求参数
    const requestData = {
      startTime: this.data.completedStartDate,
      endTime: this.data.completedEndDate,
      status: 'completed'
    };
    
    // 调用云函数获取订单数据
    wx.cloud.callFunction({
      name: 'getOrders',
      data: {
        startTime: this.data.completedStartDate,
        endTime: this.data.completedEndDate,
        status: 'completed'
      },
      success: (res) => {
        if (res.result && res.result.success) {
          let orders = res.result.data || [];
          
          // 处理订单数据
          const processedOrders = this.processOrderData(orders);
          
          // 更新数据和缓存
          this.setData({
            completedOrders: processedOrders,
            'lastLoadTime.completed': now
          });
          
          // 保存到缓存
          this.saveToCache('completed', processedOrders);
          console.log('已更新已完成订单缓存，当前时间:', new Date(now).toLocaleString());
        } else {
          wx.showToast({
            title: res.result?.message || '获取订单失败',
            icon: 'none'
          });
        }
      },
      fail: (err) => {
        console.error('获取已完成订单失败:', err);
        wx.showToast({
          title: '获取订单失败',
          icon: 'none'
        });
      },
      complete: () => {
        this.setData({ loading: false });
        if (this.data.isPullDownRefreshing) {
          wx.stopPullDownRefresh();
          this.setData({ isPullDownRefreshing: false });
        }
      }
    });
  },

  // 处理订单数据的公共方法
  processOrderData(orders) {
    return orders.map(order => {
      const isCompleted = order.status === 'completed';
      const timeToDisplay = isCompleted ? order.updateTime : order.deliveryTime;
      
      // 判断是否是今天或明天
      const displayTime = new Date(timeToDisplay);
      const today = new Date();
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      
      // 设置日期标签
      let dateTag = '';
      if (displayTime.toDateString() === today.toDateString()) {
        dateTag = '今天';
      } else if (displayTime.toDateString() === tomorrow.toDateString()) {
        dateTag = '明天';
      }
      
      // 格式化时间显示
      const month = displayTime.getMonth() + 1;
      const day = displayTime.getDate();
      const hours = displayTime.getHours().toString().padStart(2, '0');
      const minutes = displayTime.getMinutes().toString().padStart(2, '0');
      
      // 根据是否是今天/明天决定显示格式
      const timeDisplay = dateTag ? 
        `${hours}:${minutes}` : 
        `${month}/${day} ${hours}:${minutes}`;
      
      return {
        ...order,
        // 对于已完成订单，使用完成时间作为主要显示时间
        timeShort: timeDisplay,
        dateTag,
        // 保留所有时间的完整格式
        createTimeFormatted: this.formatTimeText(order.createTime),
        deliveryTimeFormatted: this.formatTimeText(order.deliveryTime),
        updateTimeFormatted: order.updateTime ? this.formatTimeText(order.updateTime) : '',
        remark: order.remark || ''
      };
    });
  },

  // 完成订单
  async completeOrder(event) {
    const orderId = event.currentTarget.dataset.id;
    if (!orderId) {
      console.error('Order ID is missing');
      return;
    }

    Dialog.confirm({
      title: '确认',
      message: '确认完成该订单？',
    }).then(async () => {
      // 立即更新UI状态
      const deliveringOrders = this.data.deliveringOrders.map(order => {
        if (order._id === orderId) {
          return {
            ...order,
            status: 'completed',
            updateTime: Date.now(),
            updateTimeFormatted: this.formatTimeText(Date.now())
          };
        }
        return order;
      });

      this.setData({
        deliveringOrders
      });

      try {
        const { result } = await wx.cloud.callFunction({
          name: 'updateOrderStatus',
          data: {
            orderId: orderId,
            status: 'completed',
            updateTime: Date.now()
          }
        });

        if (result.success) {
          wx.showToast({
            title: '订单已完成',
            icon: 'success',
            duration: 1000
          });
        } else {
          // 如果失败，回滚UI状态
          const rollbackOrders = this.data.deliveringOrders.map(order => {
            if (order._id === orderId) {
              return {
                ...order,
                status: true,
                updateTime: null,
                updateTimeFormatted: ''
              };
            }
            return order;
          });

          this.setData({
            deliveringOrders: rollbackOrders
          });
          
          throw new Error(result.message || '更新失败');
        }
      } catch (err) {
        console.error('Complete order failed:', err);
        wx.showToast({
          title: '操作失败',
          icon: 'error'
        });
      }
    }).catch(() => {
      // 用户取消操作
    });
  },

  // 从详情弹窗完成订单
  completeOrderFromDetail() {
    const orderId = this.data.currentOrder._id;
    if (!orderId) {
      console.error('Order ID is missing');
      return;
    }

    Dialog.confirm({
      title: '确认',
      message: '确认完成该订单？',
    }).then(async () => {
      // 立即更新本地订单状态
      const deliveringOrders = this.data.deliveringOrders.map(order => {
        if (order._id === orderId) {
          return {
            ...order,
            status: 'completed',
            updateTime: Date.now(),
            updateTimeFormatted: this.formatTimeText(Date.now())
          };
        }
        return order;
      });

      // 立即更新当前订单状态
      const updatedOrder = {
        ...this.data.currentOrder,
        status: 'completed',
        statusText: '已完成',
        updateTime: Date.now(),
        updateTimeFormatted: this.formatTimeText(Date.now())
      };

      this.setData({
        deliveringOrders,
        currentOrder: updatedOrder
      });

      try {
        const { result } = await wx.cloud.callFunction({
          name: 'updateOrderStatus',
          data: {
            orderId: orderId,
            status: 'completed',
            updateTime: Date.now()
          }
        });

        if (result.success) {
          wx.showToast({
            title: '订单已完成',
            icon: 'success',
            duration: 1000
          });
        } else {
          // 如果失败，回滚UI状态
          const rollbackOrders = this.data.deliveringOrders.map(order => {
            if (order._id === orderId) {
              return {
                ...order,
                status: true,
                updateTime: null,
                updateTimeFormatted: ''
              };
            }
            return order;
          });

          const rollbackOrder = {
            ...this.data.currentOrder,
            status: true,
            statusText: '配送中',
            updateTime: null,
            updateTimeFormatted: ''
          };

          this.setData({
            deliveringOrders: rollbackOrders,
            currentOrder: rollbackOrder
          });
          
          throw new Error(result.message || '更新失败');
        }
      } catch (err) {
        console.error('Complete order failed:', err);
        wx.showToast({
          title: '操作失败',
          icon: 'error'
        });
      }
    }).catch(() => {
      // 用户取消操作
    });
  }
});