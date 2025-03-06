// app.js
const { ENV_ID } = require('./config/index')

App({
  globalData: {
    cartList: [],      // 购物车列表
    cartTotalCount: 0, // 购物车商品总数
    cartTotalPrice: 0,  // 购物车总价
    userInfo: {
      avatarFileID: '',
      nickName: '请点击获取昵称',
      balance: 0,
      points: 0,
      coupons: 0
    },
    dormitoryNum: '',
    roomNumber: '',
    qunhao: '',
    isBalanceLoaded: false, // 新增标志，表示余额和积分是否已加载
    goodsDataChanged: false
  },

  onLaunch() {
    if (!wx.cloud) {
      console.error("请使用 2.2.3 或以上的基础库以使用云能力");
    } else {
      wx.cloud.init({
        // ENV_ID 为空时使用开发者工具当前选中的云环境
        env: ENV_ID || undefined,
        traceUser: true,
      });
    }

    // 优先从本地存储获取基本数据
    const localData = wx.getStorageSync('userData');
    console.log('从本地存储读取的原始数据:', localData);

    if (localData && localData.userInfo) {
      // 从本地获取用户基本信息
      const { userInfo, dormitoryNum, roomNumber, qunhao } = localData;
      
      // 更新全局数据中的基本信息
      this.globalData = { 
        ...this.globalData,
        userInfo: {
          ...this.globalData.userInfo,
          avatarFileID: userInfo.avatarFileID || '',
          nickName: userInfo.nickName || '请点击获取昵称',
          coupons: userInfo.coupons || 0,
          // 从本地存储中读取余额和积分，以便在没有网络请求时显示缓存值
          balance: userInfo.balance || 0,
          points: userInfo.points || 0
        }, 
        dormitoryNum: dormitoryNum || '', 
        roomNumber: roomNumber || '',
        qunhao: qunhao || ''
      };
      console.log('本地数据更新基本信息:', this.globalData);
    }

    // 启动时不再立即获取余额和积分信息
    // 改为在需要时调用，或使用延迟加载
    this.delayLoadUserData();
  },

  // 延迟加载用户数据
  delayLoadUserData() {
    // 使用setTimeout延迟加载非关键数据，让应用先完成关键初始化
    setTimeout(() => {
      this.getBalanceAndPoints();
    }, 2000); // 延迟2秒后加载
  },

  // 按需获取余额和积分信息的方法
  getBalanceAndPoints() {
    console.log('开始获取余额和积分信息...');
    return wx.cloud.callFunction({
      name: 'getOpenId'
    }).then(res => {
      const { openid } = res.result;
      console.log('获取到openid:', openid);
      
      if (!openid) {
        console.error('获取openid失败，无法更新余额和积分');
        return Promise.reject('无法获取openid');
      }
      
      return wx.cloud.database().collection('users').where({
        _openid: openid
      }).field({
        balance: true,
        points: true
      }).get();
    }).then(res => {
      console.log('数据库查询结果:', res.data);
      
      if (res.data.length > 0) {
        const userData = res.data[0];
        
        // 更新余额和积分
        this.globalData.userInfo.balance = userData.balance || 0;
        this.globalData.userInfo.points = userData.points || 0;
        this.globalData.isBalanceLoaded = true;

        // 更新本地存储
        wx.setStorage({
          key: 'userData',
          data: {
            userInfo: this.globalData.userInfo,
            dormitoryNum: this.globalData.dormitoryNum,
            roomNumber: this.globalData.roomNumber,
            qunhao: this.globalData.qunhao
          }
        });

        console.log('余额和积分更新完成:', this.globalData.userInfo);
        return this.globalData.userInfo;
      } else {
        console.warn('未找到用户记录，可能是新用户');
        return Promise.resolve(this.globalData.userInfo);
      }
    }).catch(err => {
      console.error('获取余额和积分失败:', err);
      return Promise.reject(err);
    });
  },

  // 新增：在需要时手动获取用户余额和积分
  ensureUserDataLoaded() {
    // 如果已加载过数据，直接返回结果
    if (this.globalData.isBalanceLoaded) {
      return Promise.resolve(this.globalData.userInfo);
    }
    // 否则加载数据
    return this.getBalanceAndPoints();
  },

  onError(err) {
    console.error('App onError:', err);
  },

  onPageNotFound(res) {
    console.error('App onPageNotFound:', res);
  },

  // 添加一个方法用于标记商品数据已变更
  markGoodsDataChanged() {
    this.globalData.goodsDataChanged = true;
  }
});
