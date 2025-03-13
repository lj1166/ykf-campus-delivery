Page({
  data: {
    userPoints: 0,
    productList: [],
    showRulesPopup: false,
    showExchangeDialog: false,
    exchangeInfo: null,
    loading: false
  },

  onLoad() {
    this.loadUserPoints();
    this.loadProducts();
  },

  onShow() {
    // 每次页面显示时更新积分
    this.loadUserPoints();
  },

  onPullDownRefresh() {
    this.loadUserPoints();
    this.loadProducts().then(() => {
      wx.stopPullDownRefresh();
    });
  },

  // 加载用户积分
  loadUserPoints() {
    const app = getApp();
    this.setData({
      userPoints: app.globalData.userInfo ? (app.globalData.userInfo.points || 0) : 0
    });
  },

  // 加载商品列表
  async loadProducts() {
    if (this.data.loading) return;

    try {
      this.setData({ loading: true });
      wx.showLoading({ title: '加载中' });

      const db = wx.cloud.database();
      const res = await db.collection('points')
        .where({
          status: 'active',
          stock: db.command.gt(0)
        })
        .orderBy('createTime', 'desc')
        .get();

      this.setData({
        productList: res.data.map(item => ({
          ...item,
          points: Number(item.points),
          stock: Number(item.stock)
        }))
      });

      wx.hideLoading();
    } catch (error) {
      console.error('加载商品列表失败:', error);
      wx.showToast({
        title: '加载失败',
        icon: 'error'
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  // 处理图片加载错误
  handleImageError(e) {
    const index = e.currentTarget.dataset.index;
    const defaultImage = '../../images/default-product.png';
    this.setData({
      [`productList[${index}].image`]: defaultImage
    });
  },

  // 显示积分规则
  showRules() {
    this.setData({ showRulesPopup: true });
  },

  // 关闭积分规则
  closeRules() {
    this.setData({ showRulesPopup: false });
  },

  // 处理兑换点击
  handleExchange(e) {
    const { id, points, stock } = e.currentTarget.dataset;
    
    // 检查是否可以兑换
    if (stock <= 0) {
      wx.showToast({
        title: '商品已售罄',
        icon: 'none'
      });
      return;
    }

    if (this.data.userPoints < points) {
      wx.showToast({
        title: '积分不足',
        icon: 'none'
      });
      return;
    }

    // 显示确认弹窗
    this.setData({
      showExchangeDialog: true,
      exchangeInfo: {
        id,
        points
      }
    });
  },

  // 确认兑换
  async confirmExchange() {
    if (!this.data.exchangeInfo) return;

    try {
      wx.showLoading({ title: '处理中' });

      const { id, points } = this.data.exchangeInfo;
      const db = wx.cloud.database();
      const _ = db.command;

      // 开始兑换流程
      const result = await wx.cloud.callFunction({
        name: 'exchangeProduct',
        data: {
          productId: id,
          points: points
        }
      });

      if (result.result.success) {
        // 更新全局用户积分
        const app = getApp();
        if (app.globalData.userInfo) {
          app.globalData.userInfo.points = (app.globalData.userInfo.points || 0) - points;
        }
        
        // 更新页面显示的积分
        this.loadUserPoints();
        
        wx.showToast({
          title: '兑换成功',
          icon: 'success'
        });
        
        // 刷新商品列表
        this.loadProducts();
      } else {
        throw new Error(result.result.message || '兑换失败');
      }
    } catch (error) {
      console.error('兑换失败:', error);
      wx.showToast({
        title: error.message || '兑换失败',
        icon: 'error'
      });
    } finally {
      wx.hideLoading();
      this.setData({
        showExchangeDialog: false,
        exchangeInfo: null
      });
    }
  },

  // 取消兑换
  cancelExchange() {
    this.setData({
      showExchangeDialog: false,
      exchangeInfo: null
    });
  }
})