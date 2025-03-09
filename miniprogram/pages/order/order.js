Page({
  data: {
    activeTab: 0,
    tabs: ['待支付', '待配送', '配送中', '已完成'],
    orders: [],
    loading: false,
    cacheExpiration: 5 * 60 * 1000, // 普通订单缓存5分钟
    completedOrdersCacheExpiration: 30 * 24 * 60 * 60 * 1000, // 已完成订单缓存30天
    lastCacheTime: 0,
    pageSize: 10,
    currentPage: 1,
    hasMore: true,
    orderCache: {}, // 缓存每个标签页的订单数据
    lastUpdateTime: {}, // 记录每个标签页的最后更新时间
    lastCompletedOrderTime: null, // 记录最后一个完成订单的时间
  },

  onLoad() {
    // 从本地存储恢复缓存数据
    const cachedData = wx.getStorageSync('orderCache');
    const lastCompletedTime = wx.getStorageSync('lastCompletedOrderTime');
    
    if (cachedData) {
      const { orderCache, lastUpdateTime } = cachedData;
      this.setData({ 
        orderCache,
        lastUpdateTime,
        lastCompletedOrderTime: lastCompletedTime
      });
      
      // 如果有当前标签的缓存数据，直接显示
      const currentCache = orderCache[this.data.activeTab];
      if (currentCache && currentCache.length > 0) {
        this.setData({ orders: currentCache });
      }
    }
    
    // 获取默认标签页的订单
    this.fetchOrders();
  },

  onShow() {
    // 检查当前标签页数据是否需要更新
    this.checkAndUpdateOrders();
  },

  // 检查是否需要更新数据
  checkAndUpdateOrders() {
    const currentTime = Date.now();
    const lastUpdate = this.data.lastUpdateTime[this.data.activeTab] || 0;
    const isCompletedTab = this.data.activeTab === 3;
    const cacheExpiration = isCompletedTab ? 
      this.data.completedOrdersCacheExpiration : 
      this.data.cacheExpiration;
    
    // 检查是否需要更新已完成订单
    if (isCompletedTab) {
      // 获取最新的已完成订单时间
      this.checkNewCompletedOrders();
    }
    
    // 如果距离上次更新超过缓存时间，或者没有缓存数据，则刷新
    if (currentTime - lastUpdate > cacheExpiration || 
        !this.data.orderCache[this.data.activeTab]) {
      this.setData({
        currentPage: 1,
        hasMore: true,
        orders: [] // 清空订单列表
      });
      this.fetchOrders(true);
    }
  },

  // 检查是否有新的已完成订单
  async checkNewCompletedOrders() {
    try {
      const db = wx.cloud.database();
      const _ = db.command;
      
      // 获取当前用户的openid
      const { result: { openid } } = await wx.cloud.callFunction({
        name: 'getOpenId'
      });

      if (!openid) {
        return;
      }

      // 查询最新的已完成订单
      const result = await db.collection('orders_completed')
        .where({ openid })
        .orderBy('completeTime', 'desc')
        .limit(1)
        .get();

      if (result.data && result.data.length > 0) {
        const latestCompleteTime = result.data[0].completeTime;
        
        // 如果有新完成的订单，更新缓存
        if (!this.data.lastCompletedOrderTime || 
            latestCompleteTime > this.data.lastCompletedOrderTime) {
          this.setData({ lastCompletedOrderTime: latestCompleteTime });
          wx.setStorageSync('lastCompletedOrderTime', latestCompleteTime);
          
          // 如果当前在已完成标签页，刷新数据
          if (this.data.activeTab === 3) {
            this.fetchOrders(true);
          }
        }
      }
    } catch (error) {
      console.error('检查新完成订单失败:', error);
    }
  },

  // 切换标签页
  onTabChange(event) {
    console.log('切换标签页:', event.detail.index);
    const newTab = event.detail.index;
    
    // 如果是同一个标签，不需要处理
    if (newTab === this.data.activeTab) {
      return;
    }

    this.setData({
      activeTab: newTab,
      currentPage: 1,
      hasMore: true,
      loading: true // 立即显示加载状态
    });

    // 检查缓存
    const cachedOrders = this.data.orderCache[newTab];
    const lastUpdate = this.data.lastUpdateTime[newTab] || 0;
    const currentTime = Date.now();
    const isCompletedTab = newTab === 3;
    const cacheExpiration = isCompletedTab ? 
      this.data.completedOrdersCacheExpiration : 
      this.data.cacheExpiration;

    if (cachedOrders && currentTime - lastUpdate <= cacheExpiration) {
      // 使用缓存数据
      this.setData({
        orders: cachedOrders,
        loading: false
      });
      
      // 如果是已完成标签页，检查是否有新完成的订单
      if (isCompletedTab) {
        this.checkNewCompletedOrders();
      }
    } else {
      // 缓存过期或无缓存，重新获取数据
      this.setData({ orders: [] });
      this.fetchOrders(true);
    }
  },

  // 获取订单列表
  async fetchOrders(forceRefresh = false) {
    // 如果已经在加载中，防止重复请求
    if (this.data.loading && !forceRefresh) {
      return;
    }

    // 如果没有更多数据，且不是强制刷新，直接返回
    if (!this.data.hasMore && !forceRefresh) {
      return;
    }

    // 如果是强制刷新，重置页码和订单列表
    if (forceRefresh) {
      this.setData({
        currentPage: 1,
        orders: [],
        loading: true
      });
    } else {
      this.setData({ loading: true });
    }

    try {
      const db = wx.cloud.database();
      const _ = db.command;
      const skip = (this.data.currentPage - 1) * this.data.pageSize;

      // 获取当前用户的openid
      const { result: { openid } } = await wx.cloud.callFunction({
        name: 'getOpenId'
      });

      if (!openid) {
        throw new Error('获取用户openid失败');
      }

      let query = { openid };
      let collection = 'orders';
      let orderByField = 'createTime';
      let orderDirection = 'desc';

      // 根据不同标签设置查询条件
      switch(this.data.activeTab) {
        case 0: // 待支付
          query.status = null;  // 修改为获取status为null的订单
          break;
        case 1: // 待配送
          query.status = false;
          break;
        case 2: // 配送中
          query.status = true;
          break;
        case 3: // 已完成
          collection = 'orders_completed';
          query = { openid };
          orderByField = 'completeTime';
          break;
      }

      const result = await db.collection(collection)
        .where(query)
        .orderBy(orderByField, orderDirection)
        .skip(skip)
        .limit(this.data.pageSize)
        .get();

      // 处理订单数据
      const orders = result.data.map((order, index) => ({
        ...order,
        createTimeStr: this.formatTime(order.createTime),
        deliveryTimeStr: this.formatTime(order.deliveryTime),
        startDeliveryTimeStr: order.startDeliveryTime ? this.formatTime(order.startDeliveryTime) : '',
        completeTimeStr: order.completeTime ? this.formatTime(order.completeTime) : '',
        uniqueKey: `order-${this.data.activeTab}-${index}-${order._id || order.order_id || Date.now()}` // 使用更可靠的生成方式
      }));

      // 更新数据和缓存
      const newOrders = forceRefresh ? orders : [...this.data.orders, ...orders];
      const currentTime = Date.now();

      this.setData({
        orders: newOrders,
        currentPage: this.data.currentPage + 1,
        hasMore: orders.length === this.data.pageSize,
        loading: false,
        ['orderCache.' + this.data.activeTab]: newOrders,
        ['lastUpdateTime.' + this.data.activeTab]: currentTime
      });

      // 保存缓存到本地存储
      wx.setStorage({
        key: 'orderCache',
        data: {
          orderCache: this.data.orderCache,
          lastUpdateTime: this.data.lastUpdateTime
        }
      });

    } catch (error) {
      console.error('获取订单列表失败:', error);
      wx.showToast({
        title: '获取订单失败',
        icon: 'none'
      });
      this.setData({ loading: false });
    }
  },

  // 页面隐藏时保存缓存
  onHide() {
    wx.setStorage({
      key: 'orderCache',
      data: {
        orderCache: this.data.orderCache,
        lastUpdateTime: this.data.lastUpdateTime
      }
    });
  },

  // 页面卸载时保存缓存
  onUnload() {
    wx.setStorage({
      key: 'orderCache',
      data: {
        orderCache: this.data.orderCache,
        lastUpdateTime: this.data.lastUpdateTime
      }
    });
  },

  // 下拉刷新
  async onPullDownRefresh() {
    try {
      await this.fetchOrders(true);
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  // 上拉加载更多
  onReachBottom() {
    if (this.data.hasMore && !this.data.loading) {
      this.fetchOrders();
    }
  },

  // 格式化时间戳
  formatTime(timestamp) {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    const now = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const year = date.getFullYear();
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const day = date.getDate().toString().padStart(2, '0');
    const hour = date.getHours().toString().padStart(2, '0');
    const minute = date.getMinutes().toString().padStart(2, '0');

    // 判断是否是今天或明天
    let dateStr = `${year}-${month}-${day}`;
    if (this.isSameDay(date, now)) {
      dateStr = '今天';
    } else if (this.isSameDay(date, tomorrow)) {
      dateStr = '明天';
    }

    return `${dateStr} ${hour}:${minute}`;
  },

  // 判断两个日期是否是同一天
  isSameDay(date1, date2) {
    return date1.getFullYear() === date2.getFullYear() &&
           date1.getMonth() === date2.getMonth() &&
           date1.getDate() === date2.getDate();
  },

  // 取消订单
  async cancelOrder(e) {
    const orderId = e.currentTarget.dataset.id;
    
    wx.showModal({
      title: '提示',
      content: '确定要取消该订单吗？',
      success: async (res) => {
        if (res.confirm) {
          wx.showLoading({
            title: '取消中...',
            mask: true
          });

          try {
            // 调用取消订单云函数
            const result = await wx.cloud.callFunction({
              name: 'cancel_order',
              data: {
                orderId: orderId
              }
            });

            wx.hideLoading();
            
            if (result.result.success) {
              wx.showToast({
                title: result.result.message,
                icon: 'success'
              });
              // 刷新订单列表
              this.fetchOrders(true);
            } else {
              wx.showToast({
                title: result.result.message,
                icon: 'none'
              });
            }
          } catch (error) {
            console.error('取消订单失败:', error);
            wx.hideLoading();
            wx.showToast({
              title: '取消订单失败',
              icon: 'none'
            });
          }
        }
      }
    });
  },

  // 去支付
  async goToPay(e) {
    const orderId = e.currentTarget.dataset.id;
    if (!orderId) return;

    // 设置加载状态
    wx.showLoading({
      title: '处理订单中...',
      mask: true
    });

    try {
      // 计算获得的积分
      const order = this.data.orders.find(o => o._id === orderId);
      if (!order) {
        throw new Error('订单不存在');
      }

      const points = this.calculatePoints(order.totalAmount);

      // 使用setTimeout模拟支付过程
      setTimeout(async () => {
        wx.hideLoading();

        try {
          const db = wx.cloud.database();
          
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
            _openid: order._openid
          }).update({
            data: {
              points: db.command.inc(points)  // 增加积分
            }
          });

          if (!userUpdateResult.stats.updated) {
            throw new Error('积分更新失败');
          }

          // 3. 显示获得积分的提示
          wx.showModal({
            title: '支付成功',
            content: `恭喜您获得${points}积分！\n本次消费${order.totalAmount}元\n享受${this.calculatePointsMultiplier(order.totalAmount)}倍积分`,
            showCancel: false,
            success: () => {
              // 刷新订单列表
              this.fetchOrders(true);
            }
          });

        } catch (error) {
          console.error('更新订单状态或积分失败:', error);
          wx.showToast({
            title: '支付状态更新失败',
            icon: 'error'
          });
        }
      }, 1500); // 模拟支付过程的时间

    } catch (error) {
      console.error('支付失败:', error);
      wx.hideLoading();
      wx.showToast({
        title: '支付失败',
        icon: 'none'
      });
    }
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
  }
})
