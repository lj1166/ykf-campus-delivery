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
      name: 'adminManagerLogin',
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

        wx.showToast({
          title: '登录成功',
          icon: 'success'
        })
        // 跳转到管理员首页
        wx.redirectTo({
          url: '../home/home'
        })
      } else {
        wx.showToast({
          title: res.result.message || '登录失败',
          icon: 'none'
        })
      }
    }).catch(err => {
      wx.hideLoading()
      wx.showToast({
        title: '登录失败',
        icon: 'none'
      })
      console.error('[云函数] [adminLogin] 调用失败：', err)
    })
  }
})