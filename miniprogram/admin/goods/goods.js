Page({
  data: {
    searchValue: '',
    categories: [],
    currentCategory: {},
    goodsList: [],
    loadingMore: false,
    noMoreData: false,
    page: 1,
    pageSize: 10,
    imageCacheMap: {},
    loadedImages: {},
    needRefresh: false,
    cacheExpiration: {
      categories: 7 * 24 * 60 * 60 * 1000,
      goods: 24 * 60 * 60 * 1000,
      images: 7 * 24 * 60 * 60 * 1000,
      tabSwitch: 30 * 60 * 1000
    },
    lastGoodsUpdate: null,
    dataModified: false,
    isTabSwitching: false,
    _hideTime: null,
    _fromTabSwitch: false
  },

  onLoad() {
    this.fetchCategories()
    this.setupIntersectionObserver()
  },

  onPullDownRefresh() {
    console.log('===== 触发下拉刷新 =====');
    
    // 显示导航栏加载动画
    wx.showNavigationBarLoading();
    
    // 保留当前分类，只重置分页和商品数据
    const currentCategory = this.data.currentCategory;
    
    this.setData({
      page: 1,
      noMoreData: false,
      goodsList: [], // 清空商品列表
      loadedImages: {} // 重置已加载图片状态
    });
    
    // 用户主动下拉刷新时，只刷新当前分类的商品，不刷新所有分类
    // 这样可以加快刷新速度
    this.fetchGoodsList(false, true)
      .then(() => {
        console.log('下拉刷新：商品列表刷新成功');
        this.setupIntersectionObserver();
        
        wx.showToast({
          title: '刷新成功',
          icon: 'success',
          duration: 1000
        });
      })
      .catch((err) => {
        console.error('下拉刷新：刷新商品列表失败', err);
        wx.showToast({
          title: '刷新失败，请重试',
          icon: 'none'
        });
      })
      .finally(() => {
        wx.hideNavigationBarLoading();
        wx.stopPullDownRefresh();
      });
  },

  // 获取分类列表
  async fetchCategories(forceRefresh = false) {
    try {
      console.log('开始获取分类列表, forceRefresh:', forceRefresh)
      
      // 检查缓存
      const cacheKey = 'categories_cache'
      const cachedData = wx.getStorageSync(cacheKey)
      const currentTime = new Date().getTime()
      
      if (!forceRefresh && cachedData) {
        try {
          const { data, timestamp } = JSON.parse(cachedData)
          // 如果缓存未过期，直接使用
          if (timestamp && (currentTime - timestamp < this.data.cacheExpiration.categories)) {
            console.log('使用分类缓存数据')
            
            // 先设置分类，然后获取商品
            const currentCategory = this.data.currentCategory && this.data.currentCategory._id ? 
              this.data.currentCategory : data[0] || {}
              
            await this.setData({
              categories: data,
              currentCategory
            })
            
            // 获取商品列表
            return await this.fetchGoodsList(false, false)
          }
        } catch (e) {
          console.error('解析分类缓存数据失败:', e)
        }
      }
      
      // 缓存过期或不存在，从服务器获取
      const db = wx.cloud.database()
      const { data } = await db.collection('category').get()
      
      if (!data || data.length === 0) {
        console.log('未获取到分类数据')
        throw new Error('未获取到分类数据')
      }
      
      console.log('获取到分类数据:', data)
      
      // 保存到缓存
      wx.setStorageSync(cacheKey, JSON.stringify({
        data: data,
        timestamp: currentTime
      }))
      
      // 确保保留当前选中的分类
      let currentCategory = this.data.currentCategory
      
      // 如果当前没有选中分类，或当前分类已不存在，则选择第一个
      if (!currentCategory || !currentCategory._id || 
          !data.find(c => c._id === currentCategory._id)) {
        currentCategory = data[0] || {}
      }
      
      await this.setData({
        categories: data,
        currentCategory
      })
      
      // 获取商品列表
      return await this.fetchGoodsList(false, forceRefresh)
    } catch (error) {
      console.error('获取分类失败：', error)
      wx.showToast({
        title: '获取分类失败',
        icon: 'none'
      })
      throw error
    }
  },

  // 获取商品列表
  async fetchGoodsList(isLoadMore = false, forceRefresh = false) {
    if (this.data.loadingMore) {
      console.log('正在加载中，跳过请求')
      return
    }

    const { currentCategory, page, pageSize, searchValue } = this.data
    
    if (!currentCategory || !currentCategory._id) {
      console.error('无效的分类信息')
      throw new Error('无效的分类信息')
    }
    
    console.log('开始获取商品列表:', {
      category: currentCategory.category_name,
      page,
      pageSize,
      searchValue,
      forceRefresh
    })
    
    // 检查缓存（优化缓存判断逻辑）
    if (!isLoadMore && !forceRefresh && !searchValue) {
      const cacheKey = `goods_${currentCategory._id}_${page}`;
      const cachedData = wx.getStorageSync(cacheKey);
      const currentTime = new Date().getTime();
      
      if (cachedData) {
        try {
          const { data, timestamp } = JSON.parse(cachedData);
          
          // 区分不同场景的缓存有效期
          let cacheValidity = this.data.cacheExpiration.goods;
          
          // 如果是标签切换场景，使用更短的缓存有效期
          if (this._fromTabSwitch) {
            cacheValidity = this.data.cacheExpiration.tabSwitch;
            this._fromTabSwitch = false; // 重置标志
          }
          
          // 判断缓存是否有效
          if (timestamp && (currentTime - timestamp < cacheValidity)) {
            console.log('使用商品列表缓存数据');
            
            // 异步处理图片缓存
            const goodsWithCachedImages = await this.processCachedImages(data)
            
            // 异步更新UI状态
            this.setData({
              goodsList: isLoadMore ? 
                [...this.data.goodsList, ...goodsWithCachedImages] : 
                goodsWithCachedImages,
              loadingMore: false,
              noMoreData: data.length < pageSize,
              lastGoodsUpdate: timestamp // 使用缓存的时间戳
            })
            
            // 重新设置观察器
            if (!isLoadMore) {
              this.setupIntersectionObserver()
            }
            
            return true
          }
        } catch (e) {
          console.error('解析商品列表缓存数据失败:', e)
        }
      }
    }
    
    this.setData({ loadingMore: true })
    
    try {
      const db = wx.cloud.database()
      
      // 构建查询条件
      const query = {
        category_id: currentCategory._id
      }
      
      if (searchValue) {
        query.name = db.RegExp({
          regexp: searchValue,
          options: 'i'
        })
      }
      
      // 异步获取商品列表
      const { data } = await db.collection('goods')
        .where(query)
        .orderBy('create_time', 'desc')
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .get()
      
      console.log('获取到商品数据:', {
        count: data.length,
        isLoadMore
      })

      // 如果不是加载更多且不是搜索，保存到缓存
      if (!isLoadMore && !searchValue) {
        const cacheKey = `goods_${currentCategory._id}_${page}`
        const currentTime = new Date().getTime()
        
        wx.setStorageSync(cacheKey, JSON.stringify({
          data: data,
          timestamp: currentTime
        }))
        
        // 更新最后更新时间
        this.setData({ lastGoodsUpdate: currentTime })
      }

      // 异步处理图片缓存
      const goodsWithCachedImages = await this.processCachedImages(data)

      const goodsList = isLoadMore ? 
        [...this.data.goodsList, ...goodsWithCachedImages] : 
        goodsWithCachedImages

      // 异步更新UI状态
      this.setData({
        goodsList,
        loadingMore: false,
        noMoreData: data.length < pageSize
      })
      
      // 重新设置观察器
      if (!isLoadMore) {
        this.setupIntersectionObserver()
      }
      
      return true
    } catch (error) {
      console.error('获取商品列表失败：', error)
      this.setData({ loadingMore: false })
      wx.showToast({
        title: '获取商品列表失败',
        icon: 'none'
      })
      throw error
    }
  },

  // 处理图片缓存
  async processCachedImages(goodsList) {
    const fsm = wx.getFileSystemManager()
    const imageCacheMap = { ...this.data.imageCacheMap }
    
    console.log('===== 初始化商品列表 =====', {
      goodsCount: goodsList.length,
      goods: goodsList
    })
    
    // 初始时设置默认图片
    const processedGoods = goodsList.map(goods => ({
      ...goods,
      cachedImage: goods.image || '', // 先使用原始图片地址
      originalImage: goods.image // 保存原始图片地址
    }))
    
    this.setData({ imageCacheMap })
    
    return processedGoods
  },

  // 新增：处理单个商品图片的方法
  async processOneImage(goods, index) {
    const { loadedImages, imageCacheMap } = this.data
    
    console.log(`[processOneImage] 开始处理商品图片 [${index}]:`, {
      goodsId: goods._id,
      originalImage: goods.originalImage,
      image: goods.image,
      isLoaded: loadedImages[goods._id],
      currentCache: imageCacheMap[goods.originalImage]
    })
    
    // 如果已经加载过或没有图片，直接返回
    if (loadedImages[goods._id] || !goods.originalImage) {
      console.log(`[processOneImage] 跳过处理 [${index}]:`, {
        alreadyLoaded: loadedImages[goods._id],
        noImage: !goods.originalImage
      })
      return
    }

    try {
      // 处理云存储图片
      let imageUrl = goods.originalImage
      
      // 检查是否是云存储文件ID
      if (imageUrl.startsWith('cloud://')) {
        try {
          console.log(`[processOneImage] 获取云存储临时链接 [${index}]:`, imageUrl)
          const { fileList } = await wx.cloud.getTempFileURL({
            fileList: [imageUrl]
          })
          
          if (fileList?.[0]?.tempFileURL) {
            imageUrl = fileList[0].tempFileURL
            console.log(`[processOneImage] 获取临时链接成功 [${index}]:`, imageUrl)
            
            // 直接更新图片URL
            this.updateGoodsImage(goods._id, index, imageUrl)
          } else {
            console.error(`[processOneImage] 获取临时链接失败 [${index}]: 无效的返回结果`)
          }
        } catch (error) {
          console.error(`[processOneImage] 获取临时链接失败 [${index}]:`, error)
        }
      } else {
        // 非云存储图片，直接使用URL
        console.log(`[processOneImage] 使用原始URL [${index}]:`, imageUrl)
        this.updateGoodsImage(goods._id, index, imageUrl)
      }
    } catch (error) {
      console.error(`[processOneImage] 处理图片失败 [${index}]:`, error)
    }
  },

  // 新增：更新商品图片的方法
  updateGoodsImage(goodsId, index, imagePath) {
    console.log(`[updateGoodsImage] 更新商品图片 [${index}]:`, {
      goodsId,
      imagePath
    })
    
    const { goodsList, loadedImages } = this.data
    
    // 更新商品列表中的图片
    const newGoodsList = [...goodsList]
    newGoodsList[index] = {
      ...newGoodsList[index],
      cachedImage: imagePath
    }
    
    // 标记图片已加载
    loadedImages[goodsId] = true
    
    this.setData({
      goodsList: newGoodsList,
      loadedImages
    })
  },

  // 新增：设置懒加载观察器
  setupIntersectionObserver() {
    console.log('[setupIntersectionObserver] 开始设置观察器')
    
    if (this.observer) {
      console.log('[setupIntersectionObserver] 清理旧观察器')
      this.observer.disconnect()
    }

    this.observer = wx.createIntersectionObserver(this, {
      observeAll: true
    })
    
    console.log('[setupIntersectionObserver] 创建新观察器')
    
    this.observer
      .relativeTo('.goods-list')
      .observe('.goods-item-observer', (res) => {
        console.log('[IntersectionObserver] 检测到元素可见:', {
          dataset: res.dataset,
          ratio: res.intersectionRatio
        })
        
        if (res.intersectionRatio > 0) {
          const index = res.dataset.index
          const goods = this.data.goodsList[index]
          
          if (goods) {
            console.log(`[IntersectionObserver] 触发图片处理 [${index}]`)
            this.processOneImage(goods, index)
          } else {
            console.log(`[IntersectionObserver] 未找到商品数据 [${index}]`)
          }
        }
      })
    
    console.log('[setupIntersectionObserver] 观察器设置完成')
  },

  // 检查文件是否存在
  checkFileExists(filePath) {
    return new Promise((resolve, reject) => {
      const fsm = wx.getFileSystemManager()
      fsm.access({
        path: filePath,
        success: () => resolve(true),
        fail: () => reject(new Error('文件不存在'))
      })
    })
  },

  // 下载文件
  downloadFile(url) {
    return new Promise((resolve, reject) => {
      wx.downloadFile({
        url,
        success: res => {
          if (res.statusCode === 200) {
            resolve(res.tempFilePath)
          } else {
            reject(new Error(`下载失败，状态码: ${res.statusCode}`))
          }
        },
        fail: err => reject(err)
      })
    })
  },

  // 保存文件到本地
  saveFile(fsm, tempFilePath) {
    return new Promise((resolve, reject) => {
      fsm.saveFile({
        tempFilePath,
        success: res => resolve(res.savedFilePath),
        fail: err => reject(err)
      })
    })
  },

  // 搜索相关
  onSearchChange(e) {
    this.setData({
      searchValue: e.detail,
      page: 1,
      noMoreData: false
    })
    this.fetchGoodsList()
  },

  // 分类点击
  onCategoryClick(e) {
    const category = e.currentTarget.dataset.category;
    const { currentCategory } = this.data;
    
    // 如果点击的是当前分类，无需操作
    if (currentCategory && currentCategory._id === category._id) {
      return;
    }
    
    // 保存当前滚动位置和数据状态（可以使用页面变量保存）
    this._lastCategoryId = currentCategory._id;
    this._lastScrollPosition = {
      id: currentCategory._id,
      position: wx.pageScrollTo ? wx.createSelectorQuery().select('.goods-list').scrollOffset() : null
    };
    
    // 设置新分类
    this.setData({
      currentCategory: category,
      page: 1,
      noMoreData: false,
      goodsList: [], // 清空商品列表
      loadedImages: {}  // 重置图片加载状态
    });
    
    // 获取该分类的商品
    // 先检查缓存是否有最近的数据
    const cacheKey = `goods_${category._id}_1`;
    const cachedData = wx.getStorageSync(cacheKey);
    const currentTime = new Date().getTime();
    
    if (cachedData) {
      try {
        const { timestamp } = JSON.parse(cachedData);
        // 分类切换时使用更长的缓存有效期，减少网络请求
        if (currentTime - timestamp < 30 * 60 * 1000) { // 30分钟内的缓存
          console.log('分类切换：使用缓存数据');
          this.fetchGoodsList(false, false); // 使用缓存加载
          return;
        }
      } catch (e) {
        console.error('解析缓存失败:', e);
      }
    }
    
    // 缓存不存在或已过期，获取新数据
    // 但不一定需要强制刷新，可以先尝试使用过期缓存
    this.fetchGoodsList(false, false).then(result => {
      if (!result) {
        // 如果无缓存数据，则强制刷新
        this.fetchGoodsList(false, true);
      }
    });
  },

  // 加载更多
  onLoadMore() {
    if (this.data.noMoreData || this.data.loadingMore) return
    this.setData({
      page: this.data.page + 1
    })
    this.fetchGoodsList(true)
  },

  // 编辑商品
  async handleEdit(e) {
    const goods = e.currentTarget.dataset.goods
    console.log('准备编辑商品:', {
      goods,
      dataset: e.currentTarget.dataset
    })

    // 通过云函数获取openid
    wx.showLoading({
      title: '准备编辑...'
    })
    
    try {
      const res = await wx.cloud.callFunction({
        name: 'getOpenId'
      })
      
      const openid = res.result.openid
      console.log('通过云函数获取到openid:', openid)
      
      // 构建完整的商品数据，确保所有字段类型正确
      const editGoods = {
        _id: goods._id,
        name: goods.name,
        price: Number(goods.price),
        description: goods.description || '',
        category_id: goods.category_id,
        category_name: this.data.categories.find(c => c._id === goods.category_id)?.category_name || '',
        image: goods.originalImage || goods.image || '',
        status: Number(goods.status || 1),
        specs: goods.specs || [],
        // 添加时间戳字段
        createTime: goods.createTime || new Date().getTime(),
        updateTime: goods.updateTime || new Date().getTime()
      }

      console.log('传递编辑商品数据:', editGoods)

      // 验证必要字段
      if (!editGoods._id || !editGoods.category_id) {
        wx.showToast({
          title: '商品数据不完整',
          icon: 'none'
        })
        return
      }

      wx.hideLoading()
      wx.navigateTo({
        url: '../product/product',
        success: (res) => {
          // 传递完整的商品数据
          res.eventChannel.emit('editGoods', editGoods)
        },
        fail: (err) => {
          console.error('跳转到编辑页面失败:', err)
          wx.showToast({
            title: '跳转失败',
            icon: 'none'
          })
        }
      })
    } catch (error) {
      console.error('获取openid失败:', error)
      wx.hideLoading()
      wx.showToast({
        title: '获取用户信息失败',
        icon: 'none'
      })
    }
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
            return { ...item, status: status === 1 ? 0 : 1 };
          }
          return item;
        });
        
        this.setData({ 
          goodsList,
          dataModified: true // 标记数据已修改
        });
        
        wx.showToast({
          title: status === 1 ? '下架成功' : '上架成功'
        })
      } else {
        const errorMsg = result.result ? result.result.message : '未知错误'
        console.error('操作失败:', errorMsg)
        throw new Error(errorMsg)
      }
    } catch (error) {
      wx.hideLoading()
      console.error('状态修改失败：', error)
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
            const goodsList = this.data.goodsList.filter(item => item._id !== id);
            this.setData({ 
              goodsList,
              dataModified: true // 标记数据已修改
            });
            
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
  },

  // 在 Page 对象中添加方法
  onSearchFocus() {
    console.log('搜索框被点击')
    wx.navigateTo({
      url: '../search/search',
      success: (res) => {
        console.log('跳转成功')
      },
      fail: (err) => {
        console.error('跳转失败', err)
      }
    })
  },

  // 页面显示时清理过期缓存并按需刷新
  onShow() {
    // 检查是否是从标签切换回来，且时间间隔很短
    const nowTime = new Date().getTime();
    const isQuickTabSwitch = this.data.isTabSwitching && 
                             this._hideTime && 
                             (nowTime - this._hideTime < 1000); // 小于1秒认为是标签切换
    
    // 重置标志
    this.setData({ isTabSwitching: false });
    
    // 标签快速切换时，完全跳过刷新逻辑
    if (isQuickTabSwitch) {
      console.log('检测到标签快速切换，跳过刷新操作');
      return;
    }
    
    // 只在第一次显示时初始化lastGoodsUpdate
    if (this.data.lastGoodsUpdate === null) {
      // 尝试从缓存中获取上次更新时间
      try {
        const cacheKey = `goods_${this.data.currentCategory._id}_1`;
        const cachedData = wx.getStorageSync(cacheKey);
        if (cachedData) {
          const { timestamp } = JSON.parse(cachedData);
          this.setData({ lastGoodsUpdate: timestamp });
        } else {
          // 如果没有缓存，设置一个近期的时间戳，避免立即刷新
          this.setData({ lastGoodsUpdate: new Date().getTime() });
        }
      } catch (e) {
        // 出错时也设置当前时间，防止频繁刷新
        this.setData({ lastGoodsUpdate: new Date().getTime() });
      }
    }
    
    // 先检查是否需要强制刷新（通过全局标记或本地标记）
    const app = getApp();
    let needForceRefresh = false;
    
    // 检查全局刷新标志（仅当进行了关键操作如添加/删除商品时）
    if (app.globalData && app.globalData.goodsDataChanged) {
      console.log('检测到全局商品数据变更，需要刷新');
      app.globalData.goodsDataChanged = false;
      needForceRefresh = true;
    }
    
    // 检查本地修改标志
    if (this.data.dataModified) {
      console.log('检测到本地数据已修改，需要刷新');
      this.setData({ dataModified: false });
      needForceRefresh = true;
    }
    
    // 检查显式刷新标志
    if (this.data.needRefresh) {
      console.log('检测到页面刷新标志，需要刷新');
      this.setData({ needRefresh: false });
      needForceRefresh = true;
    }
    
    // 仅在确实需要刷新时才执行刷新操作
    if (needForceRefresh) {
      console.log('执行商品列表强制刷新');
      this.setData({
        page: 1,
        noMoreData: false,
        goodsList: [],
        loadedImages: {}
      });
      this.fetchGoodsList(false, true).then(() => {
        console.log('强制刷新成功');
      }).catch(err => {
        console.error('强制刷新失败:', err);
      });
      return;
    }
    
    // 如果没有强制刷新需求，检查是否需要静默更新（只有严重过期时）
    // 这里设置为4小时，减少频繁刷新
    const currentTime = new Date().getTime();
    if (this.data.lastGoodsUpdate && 
        (currentTime - this.data.lastGoodsUpdate > 4 * 60 * 60 * 1000)) {
      
      console.log('数据已超过4小时未更新，执行静默刷新');
      
      // 不显示加载图标，不清空现有数据，用户无感知
      if (this.data.currentCategory && this.data.currentCategory._id) {
        // 静默获取新数据，不影响用户体验
        this.fetchGoodsList(false, true).then(() => {
          console.log('静默刷新成功');
        }).catch(err => {
          console.error('静默刷新失败:', err);
        });
      }
    }
    
    // 定期清理过期缓存，这个操作频率可以降低
    if (!this._lastCacheCleaned || (currentTime - this._lastCacheCleaned > 24 * 60 * 60 * 1000)) {
      this.cleanExpiredCache();
      this._lastCacheCleaned = currentTime;
    }
  },
  
  // 清理过期缓存
  cleanExpiredCache() {
    try {
      const currentTime = new Date().getTime()
      const keys = wx.getStorageInfoSync().keys
      
      // 只处理商品相关的缓存
      const cacheKeys = keys.filter(key => 
        key.startsWith('goods_') || 
        key === 'categories_cache'
      )
      
      cacheKeys.forEach(key => {
        const cachedData = wx.getStorageSync(key)
        if (!cachedData) return
        
        try {
          const { timestamp } = JSON.parse(cachedData)
          // 检查是否过期
          if (key === 'categories_cache') {
            if (currentTime - timestamp >= this.data.cacheExpiration.categories) {
              console.log('清理过期分类缓存:', key)
              wx.removeStorageSync(key)
            }
          } else {
            if (currentTime - timestamp >= this.data.cacheExpiration.goods) {
              console.log('清理过期商品缓存:', key)
              wx.removeStorageSync(key)
            }
          }
        } catch (e) {
          // 解析失败，可能不是JSON格式，直接删除
          wx.removeStorageSync(key)
        }
      })
      
      console.log('缓存清理完成')
    } catch (e) {
      console.error('清理缓存失败:', e)
    }
  },

  // 页面卸载时清理资源
  onUnload() {
    // 清理观察器
    if (this.observer) {
      this.observer.disconnect()
      this.observer = null
    }
  },

  // 添加页面隐藏时的处理
  onHide() {
    // 设置一个标志，表示页面正在因切换标签而隐藏
    this.setData({ isTabSwitching: true });
    
    // 记录隐藏时间，用于判断是真切换标签还是其他原因离开
    this._hideTime = new Date().getTime();
  }
})