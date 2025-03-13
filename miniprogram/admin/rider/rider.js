Page({
  data: {
    username: '',
    password: '',
    showPassword: false
  },

  onLoad() {
    // 从本地存储获取账号信息
    const adminAccount = wx.getStorageSync('adminAccount')
    if (adminAccount) {
      this.setData({
        username: adminAccount.username,
        password: adminAccount.password
      })
    }
  },

  // 切换密码显示状态
  togglePasswordVisibility() {
    this.setData({
      showPassword: !this.data.showPassword
    })
  },

  // 处理登录逻辑
  handleLogin() {
    const { username, password } = this.data

    // 验证输入
    if (!username || !password) {
      wx.showToast({
        title: '请输入账号和密码',
        icon: 'none'
      })
      return
    }

    wx.showLoading({
      title: '登录中...'
    })

    // 调用云函数验证登录
    wx.cloud.callFunction({
      name: 'adminLogin',
      data: {
        username,
        password
      }
    }).then(res => {
      wx.hideLoading()
      
      if (res.result.code === 200) {
        // 保存账号信息到本地存储
        wx.setStorageSync('adminAccount', {
          username: this.data.username,
          password: this.data.password
        })
        
        // 跳转到订单管理页面
        wx.redirectTo({
          url: '../orders/orders'
        })
      } else {
        // 登录失败
        wx.showToast({
          title: res.result.message,
          icon: 'error'
        })
      }
    }).catch(err => {
      console.error('[登录失败]', err)
      wx.hideLoading()
      wx.showToast({
        title: '系统错误，请稍后重试',
        icon: 'error'
      })
    })
  }
})