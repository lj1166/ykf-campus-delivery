const db = wx.cloud.database()
const _ = db.command

Page({
  data: {
    searchValue: '',
    goodsList: [],
    page: 1,
    pageSize: 10,
    loadingMore: false,
    noMoreData: false
  },

  onLoad(options) {
    if (options.value) {
      this.setData({ searchValue: options.value })
      this.search(options.value)
    }
  },

  onSearchChange(e) {
    this.setData({
      searchValue: e.detail
    })
  },

  onSearch() {
    this.setData({
      goodsList: [],
      page: 1,
      noMoreData: false
    })
    this.search(this.data.searchValue)
  },

  onCancel() {
    wx.navigateBack()
  },

  async search(value) {
    if (this.data.loadingMore) return
    
    this.setData({ loadingMore: true })
    try {
      let query = {}
      
      // 如果搜索值为0，查询下架商品
      if (value === '0') {
        query.status = 0
      } else if (value) {
        // 按商品名称搜索
        query.name = db.RegExp({
          regexp: value,
          options: 'i'
        })
      }

      const res = await db.collection('goods')
        .where(query)
        .skip((this.data.page - 1) * this.data.pageSize)
        .limit(this.data.pageSize)
        .get()

      this.setData({
        goodsList: this.data.page === 1 ? res.data : [...this.data.goodsList, ...res.data],
        noMoreData: res.data.length < this.data.pageSize
      })
    } catch (err) {
      wx.showToast({
        title: '搜索失败',
        icon: 'error'
      })
    } finally {
      this.setData({ loadingMore: false })
    }
  },

  onLoadMore() {
    if (this.data.noMoreData || this.data.loadingMore) return
    
    this.setData({
      page: this.data.page + 1
    }, () => {
      this.search(this.data.searchValue)
    })
  },

  // 编辑商品
  handleEdit(e) {
    const goods = e.currentTarget.dataset.goods
    console.log('编辑商品数据：', goods)
    
    // 通过云函数获取openid
    wx.showLoading({
      title: '准备编辑...'
    })
    
    wx.cloud.callFunction({
      name: 'getOpenId'
    }).then(res => {
      const { openid } = res.result
      console.log('通过云函数获取到openid:', openid)
      
      // 设置商品的openid
      goods.openid = openid
      
      // 跳转到编辑页面
      wx.hideLoading()
      wx.navigateTo({
        url: '../product/product',
        success: (res) => {
          res.eventChannel.emit('editGoods', goods)
        }
      })
    }).catch(err => {
      console.error('获取openid失败:', err)
      wx.hideLoading()
      wx.showToast({
        title: '获取用户信息失败',
        icon: 'none'
      })
    })
  },

  // 修改商品状态（上架/下架）
  async handleStatusChange(e) {
    const { id, status } = e.currentTarget.dataset
    try {
      wx.showLoading({
        title: status === 1 ? '下架中...' : '上架中...'
      })
      
      console.log('准备调用云函数，ID:', id, '当前状态:', status)
      
      // 使用云函数来绕过权限限制
      const result = await wx.cloud.callFunction({
        name: 'updateGoodsStatus',
        data: {
          goodsId: id,
          status: status === 1 ? 0 : 1
        }
      })
      
      console.log('云函数调用结果:', result)
      
      wx.hideLoading()
      
      if (result.result && result.result.code === 200) {
        // 更新本地数据
        const goodsList = this.data.goodsList.map(item => {
          if (item._id === id) {
            return { ...item, status: status === 1 ? 0 : 1 }
          }
          return item
        })
        
        this.setData({ goodsList })
        
        wx.showToast({
          title: status === 1 ? '下架成功' : '上架成功'
        })
      } else {
        throw new Error(result.result ? result.result.message : '操作失败')
      }
    } catch (error) {
      wx.hideLoading()
      wx.showToast({
        title: error.message || '操作失败',
        icon: 'none'
      })
    }
  },

  // 删除商品
  handleDelete(e) {
    const { id, image } = e.currentTarget.dataset
    wx.showModal({
      title: '提示',
      content: '确定要删除该商品吗？',
      success: async (res) => {
        if (res.confirm) {
          try {
            await wx.cloud.callFunction({
              name: 'deleteGoods',
              data: {
                goodsId: id,
                imageUrl: image
              }
            })
            
            // 更新本地数据
            const goodsList = this.data.goodsList.filter(item => item._id !== id)
            this.setData({ goodsList })
            
            wx.showToast({
              title: '删除成功'
            })
          } catch (error) {
            wx.showToast({
              title: '删除失败',
              icon: 'none'
            })
          }
        }
      }
    })
  }
}) 