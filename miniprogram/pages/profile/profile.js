const app = getApp()

Page({
 

  // 跳转到充值中心
  goToRecharge() {
    wx.navigateTo({
      url: '../../me/recharge/recharge'
    })
  },

  // 跳转到领券中心
  goToCoupon() {
    wx.navigateTo({
      url: '../../pages/coupon/coupon'
    })
  },

  // 跳转到积分商城
  goToPoints() {
    wx.navigateTo({
      url: '../../me/points/points'
    })
  },

  // 跳转到关于我们
  goToAbout() {
    wx.navigateTo({
      url: '../../me/about/about'
    })
  },

  // 跳转到邀请码页面
  goToInvite() {
    wx.navigateTo({
      url: '../../me/invite/invite'
    })
  },

  // 跳转到骑手登录页面
  goToRider() {
    wx.navigateTo({
      url: '../../admin/rider/rider'
    })
  },

  // 跳转到管理员登录页面
  goToAdmin() {
    wx.navigateTo({
      url: '../../admin/login/login'
    })
  },

  data: {
    avatarFileID: '',
    nickname: '点击登录获取昵称',
    balance: 0,
    points: 0,
    coupons: 0,
    showNicknameDialog: false,
    showAddressDialog: false,
    showGroupDialog: false,
    dormitoryNum: '',
    roomNumber: '',
    qunhao: ''
  },

  onLoad: function() {
    // 先尝试从本地存储获取用户数据
    const userData = wx.getStorageSync('userData')
    if (userData && userData.userInfo) {
      app.globalData = userData // 恢复全局数据
    }
    
    this.loadUserInfo()
    
    // 加载宿舍地址信息和群号信息
    const { dormitoryNum, roomNumber, qunhao } = app.globalData
    this.setData({
      dormitoryNum: dormitoryNum || '',
      roomNumber: roomNumber || '',
      qunhao: qunhao || ''
    })
  },

  // 显示群号输入框
  showGroupDialog: function() {
    this.setData({
      showGroupDialog: true
    })
  },

  // 关闭群号输入框
  closeGroupDialog: function() {
    this.setData({
      showGroupDialog: false
    })
  },

  // 输入群号
  onGroupInput: function(e) {
    this.setData({
      qunhao: e.detail.value
    })
  },

  // 确认修改群号
  onGroupConfirm: async function() {
    const { qunhao } = this.data
    
    if (!qunhao) {
      wx.showToast({
        title: '请输入群号',
        icon: 'error'
      })
      return
    }

    try {
      wx.showLoading({ title: '保存中...' })
      
      // 通过云函数获取openid
      const res = await wx.cloud.callFunction({
        name: 'getOpenId'
      })
      const openid = res.result.openid
      console.log('通过云函数获取到openid:', openid)

      // 更新云数据库
      await wx.cloud.database().collection('users').where({
        _openid: openid
      }).update({
        data: {
          qunhao: qunhao
        }
      })

      // 更新全局数据
      app.globalData.qunhao = qunhao

      this.setData({
        showGroupDialog: false
      })

      wx.showToast({
        title: '群号更新成功',
        icon: 'success'
      })

      // 异步保存到本地存储
      setTimeout(() => {
        wx.setStorageSync('userData', app.globalData)
        console.log('群号更新成功，已同步到本地存储:', app.globalData)
      }, 0)
    } catch (error) {
      console.error('更新群号失败:', error)
      wx.showToast({
        title: '更新失败，请重试',
        icon: 'error'
      })
    } finally {
      wx.hideLoading()
    }
  },

  // 加载用户信息
  loadUserInfo: async function() {
    try {
      console.log('开始加载用户信息')
      const app = getApp();
      const userInfo = app.globalData.userInfo || {};
      console.log('加载的用户信息:', userInfo)
      
      this.setData({
        nickname: userInfo.nickName || '点击设置昵称',
        balance: userInfo.balance || 0,
        points: userInfo.points || 0,
        coupons: userInfo.coupons || 0
      })

      let avatarUrl = userInfo.avatarFileID || '';
      console.log('全局数据中的头像URL:', avatarUrl);

      if (avatarUrl) {
        // 先检查本地缓存的头像
        const localAvatarInfo = wx.getStorageSync('localAvatarInfo')
        
        if (localAvatarInfo && localAvatarInfo.path && localAvatarInfo.fileID === avatarUrl) {
          try {
            // 验证文件是否存在
            wx.getFileSystemManager().accessSync(localAvatarInfo.path)
            console.log('使用本地缓存的头像:', localAvatarInfo.path)
            this.setData({
              avatarFileID: localAvatarInfo.path
            })
            return
          } catch (e) {
            console.log('本地头像文件不存在，需要重新下载')
            wx.removeStorageSync('localAvatarInfo')
          }
        }

        // 如果没有本地文件或文件不存在，从云存储下载
        try {
          const tempUrlRes = await wx.cloud.getTempFileURL({
            fileList: [avatarUrl]
          })

          if (tempUrlRes.fileList[0].tempFileURL) {
            const downloadRes = await wx.downloadFile({
              url: tempUrlRes.fileList[0].tempFileURL
            })

            if (downloadRes.statusCode === 200) {
              // 通过云函数获取openid
              const res = await wx.cloud.callFunction({
                name: 'getOpenId'
              })
              const openid = res.result.openid
              
              // 使用固定的文件名保存
              const localAvatarPath = `${wx.env.USER_DATA_PATH}/avatar_${openid}.jpg`
              
              // 删除可能存在的旧文件
              try {
                wx.getFileSystemManager().unlinkSync(localAvatarPath)
              } catch (e) {
                // 忽略文件不存在的错误
              }

              // 保存新文件
              wx.getFileSystemManager().saveFileSync(
                downloadRes.tempFilePath,
                localAvatarPath
              )
              
              // 更新缓存信息
              wx.setStorageSync('localAvatarInfo', {
                path: localAvatarPath,
                fileID: avatarUrl,
                timestamp: new Date().getTime()
              })
              
              console.log('头像已下载并保存:', localAvatarPath)
              this.setData({
                avatarFileID: localAvatarPath
              })
            }
          }
        } catch (error) {
          console.error('下载头像失败:', error)
          // 如果下载失败，显示默认头像
          this.setData({
            avatarFileID: '../../images/SolarUserCircleBold.png'
          })
        }
      } else {
        // 如果没有头像URL，显示默认头像
        this.setData({
          avatarFileID: '../../images/SolarUserCircleBold.png'
        })
      }
    } catch (error) {
      console.error('加载用户信息失败:', error)
      // 发生错误时显示默认头像
      this.setData({
        avatarFileID: '../../images/SolarUserCircleBold.png'
      })
    }
  },

  onShow: function() {
    // 每次页面显示时从全局数据更新积分和余额
    const app = getApp();
    const userInfo = app.globalData.userInfo || {};
    this.setData({
      balance: userInfo.balance || 0,
      points: userInfo.points || 0,
      coupons: userInfo.coupons || 0
    });
  },

  // 选择并上传头像
  onChooseImage: async function() {
    try {
      const { tempFilePaths } = await wx.chooseImage({
        count: 1,
        sourceType: ['album', 'camera'],
        sizeType: ['compressed']
      })

      if (!tempFilePaths || !tempFilePaths[0]) {
        throw new Error('请选择图片')
      }

      // 立即显示选择的图片
      this.setData({
        avatarFileID: tempFilePaths[0]
      })

      wx.showLoading({ title: '上传中...' })

      // 通过云函数获取openid
      const res = await wx.cloud.callFunction({
        name: 'getOpenId'
      })
      const openid = res.result.openid

      // 使用固定的云存储路径格式
      const cloudPath = `users/${openid}.jpg`

      // 上传到云存储
      const uploadRes = await wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: tempFilePaths[0]
      })

      if (!uploadRes || !uploadRes.fileID) {
        throw new Error('上传失败：未获取到文件ID')
      }

      // 生成固定的本地文件名
      const localAvatarPath = `${wx.env.USER_DATA_PATH}/avatar_${openid}.jpg`
      
      // 删除旧的头像文件(如果存在)
      try {
        wx.getFileSystemManager().unlinkSync(localAvatarPath)
      } catch (e) {
        // 忽略文件不存在的错误
      }

      // 保存新的头像文件并更新显示
      wx.getFileSystemManager().saveFileSync(
        tempFilePaths[0],
        localAvatarPath
      )

      // 更新本地缓存信息
      wx.setStorageSync('localAvatarInfo', {
        path: localAvatarPath,
        fileID: uploadRes.fileID,
        timestamp: new Date().getTime()
      })

      // 更新全局数据
      if (!app.globalData.userInfo) {
        app.globalData.userInfo = {}
      }
      app.globalData.userInfo.avatarFileID = uploadRes.fileID
      
      // 保存到本地存储
      wx.setStorageSync('userData', app.globalData)

      // 更新云数据库
      await wx.cloud.database().collection('users').where({
        _openid: openid
      }).update({
        data: {
          avatarFileID: uploadRes.fileID
        }
      })

      wx.showToast({
        title: '头像更新成功',
        icon: 'success'
      })
    } catch (error) {
      console.error('上传头像失败:', error)
      // 如果上传失败，恢复默认头像
      this.setData({
        avatarFileID: '../../images/SolarUserCircleBold.png'
      })
      wx.showToast({
        title: error.message || '上传失败，请重试',
        icon: 'error',
        duration: 2000
      })
    } finally {
      wx.hideLoading()
    }
  },

  // 显示昵称输入框
  showNicknameInput: function() {
    this.setData({
      showNicknameDialog: true
    })
  },

  // 关闭昵称输入框
  closeNicknameDialog: function() {
    this.setData({
      showNicknameDialog: false
    })
  },

  // 确认修改昵称
  onNickNameReview: async function() {
    const nickname = this.data.nickname
    // 检查昵称是否为空或只包含空格
    if (!nickname || nickname.trim() === '') {
      wx.showToast({
        title: '昵称不能为空',
        icon: 'error'
      })
      // 恢复原有昵称
      this.setData({
        nickname: app.globalData.userInfo?.nickName || '点击设置昵称'
      })
      return
    }

    // 确保昵称不是纯空格
    const trimmedNickname = nickname.trim()
    if (trimmedNickname !== nickname) {
      wx.showToast({
        title: '昵称不能全为空格',
        icon: 'error'
      })
      // 恢复原有昵称
      this.setData({
        nickname: app.globalData.userInfo?.nickName || '点击设置昵称'
      })
      return
    }

    try {
      wx.showLoading({ title: '保存中...' })

      // 通过云函数获取openid
      const res = await wx.cloud.callFunction({
        name: 'getOpenId'
      })
      const openid = res.result.openid
      console.log('通过云函数获取到openid:', openid)

      // 检查用户是否已存在
      const userCheck = await wx.cloud.database().collection('users').where({
        _openid: openid
      }).count()

      if (userCheck.total === 0) {
        // 首次登录，创建新用户记录
        console.log('首次登录，创建新用户记录')
        await wx.cloud.database().collection('users').add({
          data: {
            openid: openid,  // 显式存储openid字段
            nickName: nickname,
            balance: 0,
            points: 0,
            coupons: 0,
            avatarFileID: '',
            dormitoryNum: '',
            roomNumber: '',
            qunhao: '',
            createTime: new Date()
          }
        })

        // 更新全局数据
        app.globalData.userInfo = {
          ...app.globalData.userInfo,
          nickName: nickname,
          balance: 0,
          points: 0,
          coupons: 0
        }
      } else {
        // 已存在用户，只更新昵称
        await wx.cloud.database().collection('users').where({
          _openid: openid
        }).update({
          data: {
            nickName: nickname
          }
        })

        // 更新全局数据中的昵称
        app.globalData.userInfo = app.globalData.userInfo || {}
        app.globalData.userInfo.nickName = nickname
      }

      // 立即保存到本地存储
      wx.setStorageSync('userData', app.globalData)
      console.log('用户数据更新成功，已同步到本地存储:', app.globalData)

      this.setData({
        showNicknameDialog: false,
        nickname: nickname
      })

      wx.showToast({
        title: userCheck.total === 0 ? '创建成功' : '修改成功',
        icon: 'success'
      })

      // 如果是首次登录，刷新页面显示
      if (userCheck.total === 0) {
        this.loadUserInfo()
      }
    } catch (error) {
      console.error('操作失败:', error)
      wx.showToast({
        title: '操作失败，请重试',
        icon: 'error'
      })
      // 恢复原有昵称
      this.setData({
        nickname: app.globalData.userInfo?.nickName || '点击登录获取昵称'
      })
    } finally {
      wx.hideLoading()
    }
  },
  // 显示地址输入框
  showAddressDialog: function() {
    this.setData({
      showAddressDialog: true
    })
  },

  // 关闭地址输入框
  closeAddressDialog: function() {
    this.setData({
      showAddressDialog: false
    })
  },

  // 输入宿舍号
  onDormitoryInput: function(e) {
    this.setData({
      dormitoryNum: e.detail.value
    })
  },

  // 输入门牌号
  onRoomInput: function(e) {
    this.setData({
      roomNumber: e.detail.value
    })
  },

  // 确认修改地址
  onAddressConfirm: async function() {
    const { dormitoryNum, roomNumber } = this.data
    
    if (!dormitoryNum || !roomNumber) {
      wx.showToast({
        title: '请填写完整地址信息',
        icon: 'error'
      })
      return
    }

    try {
      wx.showLoading({ title: '保存中...' })
      
      // 通过云函数获取openid
      const res = await wx.cloud.callFunction({
        name: 'getOpenId'
      })
      const openid = res.result.openid
      console.log('通过云函数获取到openid:', openid)

      // 更新云数据库
      await wx.cloud.database().collection('users').where({
        _openid: openid
      }).update({
        data: {
          dormitoryNum: dormitoryNum,
          roomNumber
        }
      })

      // 更新全局数据
      app.globalData.dormitoryNum = dormitoryNum
      app.globalData.roomNumber = roomNumber

      this.setData({
        showAddressDialog: false
      })

      wx.showToast({
        title: '地址更新成功',
        icon: 'success'
      })

      // 异步保存到本地存储
      setTimeout(() => {
        wx.setStorageSync('userData', app.globalData)
        console.log('地址更新成功，已同步到本地存储:', app.globalData)
      }, 0)
    } catch (error) {
      console.error('更新地址失败:', error)
      wx.showToast({
        title: '更新失败，请重试',
        icon: 'error'
      })
    } finally {
      wx.hideLoading()
    }
  }
})