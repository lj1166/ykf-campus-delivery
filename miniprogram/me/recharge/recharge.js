Page({
  data: {
    active: 0,
    userInfo: {},
    rechargeOptions: [
      { value: 50, bonus: Math.floor(50 * 8) },
      { value: 100, bonus: Math.floor(100 * 9) },
      { value: 200, bonus: Math.floor(200 * 10) },
      { value: 300, bonus: Math.floor(300 * 11) },
      { value: 500, bonus: Math.floor(500 * 13) },
      { value: 1000, bonus: Math.floor(1000 * 18) }
    ],
    selectedAmount: 0,
    customAmount: 0,
    rechargeRecords: []
  },

  onLoad() {
    this.getUserInfo();
  },

  onShow() {
    if (this.data.active === 1) {
      this.getRechargeRecords();
    }
  },

  onTabChange: function(event) {
    const active = event.detail.index;
    this.setData({ active });

    if (active === 1) {
      this.getRechargeRecords();
    }
  },

  // 获取用户信息
  getUserInfo() {
    wx.showLoading({ title: '加载中...' });
    
    try {
      const app = getApp();
      const userInfo = app.globalData.userInfo;
      
      // 处理余额格式
      if (userInfo && userInfo.balance) {
        // 将余额处理为最多两位小数
        userInfo.balance = Math.floor(userInfo.balance * 100) / 100;
      }
      
      // 直接使用全局用户信息
      this.setData({ userInfo });
    } catch (err) {
      console.error('获取用户信息失败', err);
      wx.showToast({
        title: '获取用户信息失败',
        icon: 'none'
      });
    } finally {
      wx.hideLoading();
    }
  },

  // 获取充值记录
  getRechargeRecords() {
    wx.showLoading({ title: '加载记录...' });
    
    try {
      // 使用云数据库获取充值记录
      const db = wx.cloud.database();
      
      // 先获取用户openid
      wx.cloud.callFunction({
        name: 'getOpenId'
      }).then(res => {
        const openid = res.result.openid;
        
        // 查询该用户的充值记录
        return db.collection('recharge_orders')
          .where({
            openid: openid
          })
          .orderBy('createTime', 'desc')
          .limit(10)
          .get();
      }).then(res => {
        if (res.data && res.data.length > 0) {
          // 格式化时间
          const records = res.data.map(item => {
            if (item.createTime) {
              const date = new Date(item.createTime);
              item.createTime = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
            }
            return item;
          });
          
          this.setData({ rechargeRecords: records });
        } else {
          // 无充值记录
          this.setData({ rechargeRecords: [] });
        }
        
        wx.hideLoading();
      }).catch(err => {
        console.error('获取充值记录失败', err);
        wx.showToast({
          title: '获取充值记录失败',
          icon: 'none'
        });
        wx.hideLoading();
      });
    } catch (err) {
      console.error('获取充值记录失败', err);
      wx.showToast({
        title: '获取充值记录失败',
        icon: 'none'
      });
      wx.hideLoading();
    }
  },

  // 选择充值金额
  selectAmount(e) {
    const amount = Number(e.currentTarget.dataset.amount);
    this.setData({ 
      selectedAmount: amount,
      customAmount: 0 
    });
  },

  // 输入自定义金额
  onCustomAmountInput(e) {
    const value = e.detail.value;
    // 确保只能输入整数
    const intValue = parseInt(value) || 0;
    
    this.setData({
      customAmount: intValue,
      selectedAmount: intValue > 0 ? intValue : 0
    });
  },

  // 计算赠送积分
  calculateBonus(amount) {
    // 基础积分比例为8倍
    const baseRate = 8;
    
    // 每充值100元增加1倍，最高20倍
    const additionalRate = Math.min(12, Math.floor(amount / 100));
    const finalRate = Math.min(20, baseRate + additionalRate);
    
    // 计算积分（向下取整）
    const points = Math.floor(amount * finalRate);
    
    return points;
  },

  // 立即充值
  rechargeNow() {
    const amount = this.data.selectedAmount;
    
    if (!amount || amount <= 0) {
      wx.showToast({
        title: '请选择或输入有效的充值金额',
        icon: 'none'
      });
      return;
    }

    wx.showModal({
      title: '确认充值',
      content: `您确定要充值 ¥${amount} 吗？`,
      success: (res) => {
        if (res.confirm) {
          this.processRecharge(amount);
        }
      }
    });
  },

  // 处理充值逻辑
  processRecharge(amount) {
    wx.showLoading({ title: '充值中...' });
    
    try {
      // 确保充值金额为整数
      amount = parseInt(amount) || 0;
      
      if (amount <= 0) {
        wx.hideLoading();
        wx.showToast({
          title: '充值金额必须为正整数',
          icon: 'none'
        });
        return;
      }
      
      const pointsAdded = this.calculateBonus(amount);
      const app = getApp();
      
      // 使用云数据库直接更新用户数据
      const db = wx.cloud.database();
      
      // 获取当前用户openid
      wx.cloud.callFunction({
        name: 'getOpenId'
      }).then(res => {
        const openid = res.result.openid;
        
        // 创建充值订单记录
        return db.collection('recharge_orders').add({
          data: {
            openid,
            amount,
            pointsAdded,
            status: 'success',
            createTime: db.serverDate()
          }
        }).then(() => {
          // 先获取当前用户数据
          return db.collection('users').where({
            _openid: openid
          }).get();
        }).then(userRes => {
          if (userRes.data.length > 0) {
            const userData = userRes.data[0];
            // 计算新余额，确保精度
            const currentBalance = userData.balance || 0;
            // 先转为整数
            const newBalance = parseInt(currentBalance) + amount;
            
            console.log('充值前余额:', currentBalance);
            console.log('充值金额:', amount);
            console.log('计算后新余额:', newBalance);
            
            // 更新用户余额和积分
            return db.collection('users').where({
              _openid: openid
            }).update({
              data: {
                balance: newBalance,
                points: db.command.inc(pointsAdded)
              }
            });
          }
        });
      }).then(() => {
        // 更新本地用户信息
        const userInfo = this.data.userInfo;
        // 计算新余额
        userInfo.balance = parseInt(userInfo.balance || 0) + amount;
        userInfo.points = (userInfo.points || 0) + pointsAdded;
        
        this.setData({ userInfo });
        
        // 更新全局数据
        app.globalData.userInfo = userInfo;
        
        // 把更新后的数据存入本地存储
        wx.setStorage({
          key: 'userData',
          data: {
            userInfo: app.globalData.userInfo,
            dormitoryNum: app.globalData.dormitoryNum,
            roomNumber: app.globalData.roomNumber,
            qunhao: app.globalData.qunhao
          }
        });
        
        wx.hideLoading();
        
        wx.showToast({
          title: '充值成功',
          icon: 'success'
        });
        
        // 切换到充值记录标签页并刷新
        setTimeout(() => {
          this.setData({ active: 1 });
          this.getRechargeRecords();
        }, 1500);
      }).catch(err => {
        wx.hideLoading();
        console.error('充值失败：', err);
        wx.showToast({
          title: '充值失败，请稍后重试',
          icon: 'none'
        });
      });
    } catch (err) {
      wx.hideLoading();
      console.error('充值处理失败', err);
      wx.showToast({
        title: '充值处理失败，请稍后重试',
        icon: 'none'
      });
    }
  }
})