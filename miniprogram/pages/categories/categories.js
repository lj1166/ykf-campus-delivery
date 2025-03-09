// pages/categories/categories.js
Page({

  /**
   * 页面的初始数据
   */
  data: {
    categories: [],
    currentCategory: null,
    goodsList: [],
    searchValue: '',
    pageSize: 10,
    currentPage: 1,
    loadingMore: false,
    noMoreData: false,
    isLoading: false,
    categoryGoodsCache: {},
    showSkuPopup: false,
    showCart: false,
    currentGoods: null,
    selectedSpecs: {},
    selectedPrice: '0.00',
    cartList: [],
    totalPrice: 0,
    totalCount: 0,
    animationState: {}, // 初始化动画状态对象
    imageCacheExpiration: 14 * 24 * 60 * 60 * 1000, // 图片缓存14天
    dataCacheExpiration: 14 * 24 * 60 * 60 * 1000, // 商品数据缓存改为7天
    lastCacheTime: 0, // 上次缓存时间
    useCache: true, // 是否使用缓存
    categoryList: []
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    // 尝试从缓存加载数据
    this.loadDataFromCache();
    
    // 从全局数据获取购物车状态，确保有默认值
    const app = getApp();
    if (!app.globalData.cartList) {
      app.globalData.cartList = [];
    }
    if (typeof app.globalData.cartTotalCount === 'undefined') {
      app.globalData.cartTotalCount = 0;
    }
    if (typeof app.globalData.cartTotalPrice === 'undefined') {
      app.globalData.cartTotalPrice = '0.00';
    }
    
    this.setData({
      cartList: app.globalData.cartList || [],
      totalCount: app.globalData.cartTotalCount || 0,
      totalPrice: app.globalData.cartTotalPrice || '0.00'
    });
  },

  /**
   * 生命周期函数--监听页面初次渲染完成
   */
  onReady() {

  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow() {
    // 更新购物车显示，确保有默认值
    const app = getApp();
    if (!app.globalData.cartList) {
      app.globalData.cartList = [];
    }
    if (typeof app.globalData.cartTotalCount === 'undefined') {
      app.globalData.cartTotalCount = 0;
    }
    if (typeof app.globalData.cartTotalPrice === 'undefined') {
      app.globalData.cartTotalPrice = '0.00';
    }
    
    this.setData({
      cartList: app.globalData.cartList || [],
      totalCount: app.globalData.cartTotalCount || 0,
      totalPrice: app.globalData.cartTotalPrice || '0.00'
    });
  },

  /**
   * 生命周期函数--监听页面隐藏
   */
  onHide() {

  },

  /**
   * 生命周期函数--监听页面卸载
   */
  onUnload() {
    // 不再在这里清理缓存
  },

  /**
   * 页面相关事件处理函数--监听用户下拉动作
   */
  onPullDownRefresh() {
    // 防止重复刷新
    if (this.data.isLoading) {
      wx.stopPullDownRefresh();
      return;
    }

    wx.showNavigationBarLoading();
    
    // 先重置状态
    this.setData({
      goodsList: [],
      currentPage: 1,
      noMoreData: false,
      loadingMore: false
    });
    
    // 清除缓存并重新加载数据
    this.clearCache();
    // 先加载分类数据，再加载商品列表
    this.loadCategories()
      .then(() => {
        return this.loadGoodsList(true);
      })
      .then(() => {
        wx.showToast({
          title: '刷新成功',
          icon: 'success',
          duration: 1000
        });
      })
      .catch(error => {
        wx.showToast({
          title: '刷新失败',
          icon: 'error',
          duration: 1000
        });
        console.error('Refresh failed:', error);
      })
      .finally(() => {
        wx.hideNavigationBarLoading();
        wx.stopPullDownRefresh();
      });
  },

  /**
   * 页面上拉触底事件的处理函数
   */
  onReachBottom() {
    if (!this.data.isLoading && !this.data.noMoreData) {
      this.loadGoodsList(false);
    }
  },

  /**
   * 用户点击右上角分享
   */
  onShareAppMessage() {

  },

  // 从缓存加载数据
  async loadDataFromCache() {
    try {
      const categoriesCache = wx.getStorageSync('categories_cache');
      const lastCacheTime = wx.getStorageSync('categories_cache_time') || 0;
      const currentTime = new Date().getTime();
      
      if (categoriesCache && (currentTime - lastCacheTime < this.data.dataCacheExpiration)) {
        const parsedCache = JSON.parse(categoriesCache);
        
        // 缓存有效，直接使用缓存数据，不再每次检查商品状态
        this.setData({
          categories: parsedCache.categories,
          currentCategory: parsedCache.currentCategory,
          goodsList: parsedCache.goodsList,
          categoryGoodsCache: parsedCache.categoryGoodsCache || {},
          currentPage: 2,
          noMoreData: parsedCache.goodsList.length < this.data.pageSize,
          lastCacheTime: lastCacheTime
        });
        
        // 只有当缓存接近过期（剩余1天）时，才在后台刷新数据
        const remainingTime = this.data.dataCacheExpiration - (currentTime - lastCacheTime);
        if (remainingTime < 24 * 60 * 60 * 1000) {
          this.refreshCacheInBackground();
        }
      } else {
        // 缓存不存在或已过期，从服务器加载
        await this.loadCategories();
      }
    } catch (error) {
      console.error('从缓存加载数据失败:', error);
      await this.loadCategories();
    }
  },

  // 在后台刷新缓存数据
  async refreshCacheInBackground() {
    try {
      const currentTime = new Date().getTime();
      // 如果距离上次缓存时间超过1天，则在后台刷新
      if (currentTime - this.data.lastCacheTime > 24 * 60 * 60 * 1000) {
        console.log('在后台刷新缓存数据');
        
        const db = wx.cloud.database();
        // 获取分类
        const categoryRes = await db.collection('category')
          .field({
            _id: true,
            category_name: true,
            update_time: true // 添加更新时间字段
          })
          .get();
        
        if (categoryRes.data.length === 0) {
          return;
        }
        
        // 获取当前分类的商品
        const currentCategoryId = this.data.currentCategory._id;
        const goodsRes = await db.collection('goods')
          .where({
            category_id: currentCategoryId
          })
          .field({
            _id: true,
            name: true,
            description: true,
            price: true,
            image: true,
            specs: true,
            update_time: true, // 添加更新时间字段
            status: true // 添加状态字段
          })
          .orderBy('sort', 'desc')
          .limit(this.data.pageSize)
          .get();

        // 处理价格格式并过滤下架商品
        const formattedGoods = goodsRes.data
          .filter(item => item.status === 1) // 再次确保过滤掉下架商品
          .map(item => ({
            ...item,
            price: parseFloat(item.price).toFixed(2)
          }));

        // 更新缓存
        const categoryGoodsCache = {...this.data.categoryGoodsCache};
        categoryGoodsCache[currentCategoryId] = formattedGoods;
        
        // 保存到本地存储
        const cacheData = {
          categories: categoryRes.data,
          currentCategory: this.data.currentCategory,
          goodsList: formattedGoods,
          categoryGoodsCache: categoryGoodsCache,
          updateTime: currentTime // 添加更新时间戳
        };
        
        wx.setStorageSync('categories_cache', JSON.stringify(cacheData));
        wx.setStorageSync('categories_cache_time', currentTime);
        
        // 更新缓存相关状态，但不直接更新goodsList避免重复
        this.setData({
          categories: categoryRes.data,
          categoryGoodsCache: categoryGoodsCache,
          lastCacheTime: currentTime
          // 移除直接更新goodsList的代码
        });
      }
    } catch (error) {
      console.error('后台刷新缓存失败:', error);
    }
  },

  // 加载分类列表
  async loadCategories() {
    wx.showLoading({
      title: '加载中...',
      mask: true
    });

    try {
      const db = wx.cloud.database();
      const res = await db.collection('category')
        .orderBy('_id', 'asc')  // 添加排序以确保数据一致性
        .get()
      
      // 确保每个项目都有唯一的_id
      const categories = res.data.map((item, index) => ({
        ...item,
        uniqueKey: item._id || `category-${index}` // 使用_id或生成备用key
      }))
      
      // 确保有分类数据
      if (categories && categories.length > 0) {
        this.setData({
          categoryList: categories,
          categories: categories, // 保持与缓存结构一致
          currentCategory: categories[0] // 设置第一个分类为当前分类
        });
        
        // 加载第一个分类的商品
        await this.loadGoodsList(true);
      } else {
        wx.showToast({
          title: '没有分类数据',
          icon: 'none'
        });
      }
    } catch (err) {
      console.error('加载分类失败:', err);
      wx.showToast({
        title: '加载失败',
        icon: 'none'
      })
    } finally {
      wx.hideLoading();
    }
  },

  // 加载商品列表
  async loadGoodsList(reset = false) {
    if (this.data.loadingMore || (this.data.noMoreData && !reset) || this.data.isLoading) return;

    // 检查currentCategory是否存在
    if (!this.data.currentCategory) {
      console.error('当前分类为空');
      // 如果分类列表存在但当前分类为空，设置第一个分类为当前分类
      if (this.data.categoryList && this.data.categoryList.length > 0) {
        this.setData({
          currentCategory: this.data.categoryList[0]
        });
      } else {
        // 如果分类列表也为空，尝试重新加载分类
        await this.loadCategories();
        return; // 加载完分类后会自动调用loadGoodsList，所以这里直接返回
      }
    }

    this.setData({ 
      isLoading: true,
      loadingMore: !reset
    });
    
    const categoryId = this.data.currentCategory._id;
    const page = reset ? 1 : this.data.currentPage;

    try {
      // 检查缓存
      if (reset && this.data.categoryGoodsCache[categoryId]) {
        const cachedList = this.data.categoryGoodsCache[categoryId];
        this.setData({
          goodsList: cachedList,
          isLoading: false,
          currentPage: 2,
          noMoreData: false
        });
        this.cacheImages(cachedList);
        return;
      }

      const db = wx.cloud.database();
      const res = await db.collection('goods')
        .where({
          category_id: categoryId
        })
        .field({
          _id: true,
          name: true,
          description: true,
          price: true,
          image: true,
          specs: true  // 添加规格字段
        })
        .orderBy('sort', 'desc')
        .skip((page - 1) * this.data.pageSize)
        .limit(this.data.pageSize)
        .get();

      const formattedData = res.data.map(item => ({
        ...item,
        price: parseFloat(item.price).toFixed(2)
      }));

      let newList = [];
      if (reset) {
        // 如果是重置，直接使用新数据
        newList = formattedData;
      } else {
        // 如果是加载更多，先合并再去重
        const oldList = this.data.goodsList || [];
        const combinedList = [...oldList, ...formattedData];
        
        // 通过商品ID去重
        const idSet = new Set();
        newList = combinedList.filter(item => {
          if (idSet.has(item._id)) {
            return false;
          }
          idSet.add(item._id);
          return true;
        });
      }
      
      // 更新缓存
      const categoryGoodsCache = {...this.data.categoryGoodsCache};
      if (reset) {
        categoryGoodsCache[categoryId] = newList;
      } else if (categoryGoodsCache[categoryId]) {
        // 如果是加载更多，确保缓存也去重
        const cachedItems = categoryGoodsCache[categoryId] || [];
        const combined = [...cachedItems, ...formattedData];
        
        // 对缓存数据也进行去重
        const idSet = new Set();
        categoryGoodsCache[categoryId] = combined.filter(item => {
          if (idSet.has(item._id)) {
            return false;
          }
          idSet.add(item._id);
          return true;
        });
      } else {
        categoryGoodsCache[categoryId] = newList;
      }
      
      this.setData({
        goodsList: newList,
        currentPage: page + 1,
        noMoreData: formattedData.length < this.data.pageSize,
        categoryGoodsCache: categoryGoodsCache
      });
      
      // 更新本地存储缓存
      const cacheData = {
        categories: this.data.categories,
        currentCategory: this.data.currentCategory,
        goodsList: this.data.goodsList,
        categoryGoodsCache: categoryGoodsCache
      };
      
      wx.setStorageSync('categories_cache', JSON.stringify(cacheData));
      wx.setStorageSync('categories_cache_time', new Date().getTime());
      
      this.cacheImages(formattedData);
    } catch (error) {
      console.error('Load goods failed:', error);
      throw error;
    } finally {
      this.setData({ 
        isLoading: false,
        loadingMore: false
      });
    }
  },

  // 点击分类
  async onCategoryClick(e) {
    if (this.data.isLoading) return; // 防止重复点击
    
    const category = e.currentTarget.dataset.category;
    if (category._id === this.data.currentCategory._id) return; // 避免重复加载

    this.setData({
      currentCategory: category,
      goodsList: [],
      currentPage: 1,
      noMoreData: false
    });

    await this.loadGoodsList(true);
    wx.hideLoading();
    
    // 更新本地存储中的当前分类
    try {
      const categoriesCache = wx.getStorageSync('categories_cache');
      if (categoriesCache) {
        const parsedCache = JSON.parse(categoriesCache);
        parsedCache.currentCategory = category;
        parsedCache.goodsList = this.data.goodsList;
        wx.setStorageSync('categories_cache', JSON.stringify(parsedCache));
      }
    } catch (error) {
      console.error('更新缓存中的当前分类失败:', error);
    }
  },

  // 搜索相关
  onSearchChange(e) {
    this.setData({
      searchValue: e.detail
    });
  },

  onSearch() {
    // 实现搜索功能
    // TODO: 根据searchValue搜索商品
  },

  // 优化滚动加载
  onLoadMore() {
    if (!this.data.isLoading && !this.data.noMoreData) {
      this.loadGoodsList();
    }
  },

  // 清除缓存
  clearCache() {
    try {
      // 清除内存中的缓存
      this.setData({
        categoryGoodsCache: {}
      });
      
      // 清除本地存储中的缓存
      wx.removeStorageSync('categories_cache');
      wx.removeStorageSync('categories_cache_time');
      
      // 清除图片缓存
      const goodsList = this.data.goodsList || [];
      goodsList.forEach(item => {
        if (item._id) {
          wx.removeStorageSync(item._id);
        }
      });
      
      console.log('缓存已清除');
    } catch (error) {
      console.error('清除缓存失败:', error);
    }
  },

  navigateToSearch() {
    wx.navigateTo({
      url: '/pages/search/search'
    })
  },

  // 优化图片缓存逻辑
  cacheImages: function(goodsList) {
    if (!goodsList || !Array.isArray(goodsList)) return;
    
    const cacheExpiration = this.data.imageCacheExpiration;
    const currentTime = new Date().getTime();
    const fs = wx.getFileSystemManager();
    const USER_PATH = `${wx.env.USER_DATA_PATH}/imgcache`;
    
    // 确保缓存目录存在
    try {
      fs.accessSync(USER_PATH);
    } catch (e) {
      fs.mkdirSync(USER_PATH, true);
    }

    // 获取全局图片缓存映射
    let globalImageCache = wx.getStorageSync('globalImageCache') || {};
    let hasNewCache = false;
    
    goodsList.forEach((item) => {
      if (!item.image) return;
      
      // 使用图片URL作为缓存key
      const cacheKey = item.image;
      
      // 检查全局缓存中是否存在且未过期
      if (globalImageCache[cacheKey]) {
        const { localPath, timestamp } = globalImageCache[cacheKey];
        if (timestamp && (currentTime - timestamp < cacheExpiration)) {
          try {
            // 验证文件是否存在
            fs.accessSync(localPath);
            item.cachedImage = localPath;
            return;
          } catch (e) {
            // 文件不存在，从缓存中移除
            delete globalImageCache[cacheKey];
            hasNewCache = true;
          }
        }
      }
      
      // 如果没有缓存或缓存无效，下载图片
      const fileExt = item.image.split('.').pop().split('?')[0] || 'jpg';
      const fileName = item.image.split('/').pop().split('?')[0];
      const localPath = `${USER_PATH}/${fileName}`;
      
      wx.downloadFile({
        url: item.image,
        success: (res) => {
          if (res.statusCode === 200) {
            try {
              // 将临时文件保存到本地
              fs.copyFileSync(res.tempFilePath, localPath);
              
              // 更新全局缓存
              globalImageCache[cacheKey] = {
                localPath: localPath,
                timestamp: Date.now()
              };
              
              // 使用本地文件路径
              item.cachedImage = localPath;
              hasNewCache = true;
              
              // 更新UI，确保图片立即显示
              this.setData({
                goodsList: this.data.goodsList
              });
              
              // 保存更新后的全局缓存
              if (hasNewCache) {
                wx.setStorageSync('globalImageCache', globalImageCache);
              }
            } catch (e) {
              console.error('保存图片文件失败:', e);
              item.cachedImage = item.image;
            }
          } else {
            item.cachedImage = item.image;
          }
        },
        fail: () => {
          item.cachedImage = item.image;
        }
      });
    });
  },

  // 图片加载错误处理
  onImageError: function(e) {
    const index = e.currentTarget.dataset.index;
    const goodsList = this.data.goodsList;
    
    if (goodsList[index]) {
      // 图片加载失败时使用原始URL，但不删除缓存
      goodsList[index].cachedImage = goodsList[index].image;
      this.setData({
        [`goodsList[${index}].cachedImage`]: goodsList[index].image
      });
    }
  },

  // 打开规格选择弹窗
  async onSelectGoods(e) {
    const index = e.currentTarget.dataset.index;
    const goods = this.data.goodsList[index];
    
    // 直接使用已经获取的规格信息
    if (goods.specs) {
      this.setData({
        currentGoods: goods,
        showSkuPopup: true,
        selectedSpecs: {},
        selectedPrice: '0.00'
      });
    } else {
      wx.showToast({
        title: '商品信息不完整',
        icon: 'none'
      });
    }
  },

  // 关闭规格选择弹窗
  onCloseSkuPopup() {
    this.setData({
      showSkuPopup: false,
      currentGoods: null,
      selectedSpecs: {},
      selectedPrice: '0.00'
    });
  },

  // 选择规格
  onSelectSpec(e) {
    const { typeIndex, valueIndex } = e.currentTarget.dataset;
    const key = `${typeIndex}-${valueIndex}`;
    const selectedSpecs = { ...this.data.selectedSpecs };
    
    if (selectedSpecs[key]) {
      // 如果已选中，则取消选中
      delete selectedSpecs[key];
    } else {
      // 如果未选中，则选中
      selectedSpecs[key] = true;
    }
    
    // 计算所有选中规格的附加价格
    let totalSpecPrice = 0;
    Object.keys(selectedSpecs).forEach(key => {
      const [tIndex, vIndex] = key.split('-');
      const spec = this.data.currentGoods.specs[tIndex];
      const valueObj = spec.values[vIndex];
      if (valueObj && valueObj.price) {
        totalSpecPrice += parseFloat(valueObj.price);
      }
    });
    
    this.setData({
      selectedSpecs,
      selectedPrice: totalSpecPrice.toFixed(2)
    });
  },

  // 添加到购物车
  async onAddToCart() {
    const { currentGoods, selectedSpecs, selectedPrice } = this.data;
    
    // 验证选择的规格价格是否大于0
    if (parseFloat(selectedPrice) <= 0) {
      wx.showToast({
        title: '请选择商品规格',
        icon: 'none'
      });
      return;
    }
    
    // 添加商品上架状态检查
    try {
      const db = wx.cloud.database();
      const goodsRes = await db.collection('goods')
        .doc(currentGoods._id)
        .field({ status: true })
        .get();
        
      if (!goodsRes.data || goodsRes.data.status !== 1) {
        wx.showToast({
          title: '该商品已售空',
          icon: 'none',
          duration: 2000
        });
        // 关闭规格选择弹窗
        this.onCloseSkuPopup();
        return;
      }
      
      // 继续原有的添加购物车逻辑
      // 构建规格数组
      const selectedSpecsArray = [];
      
      // 按规格类型分组选中的规格值
      const groupedSpecs = {};
      Object.keys(selectedSpecs).forEach(key => {
        const [typeIndex, valueIndex] = key.split('-');
        if (!groupedSpecs[typeIndex]) {
          groupedSpecs[typeIndex] = [];
        }
        groupedSpecs[typeIndex].push(valueIndex);
      });
      
      // 构建规格显示文本
      Object.entries(groupedSpecs).forEach(([typeIndex, valueIndexes]) => {
        const spec = currentGoods.specs[typeIndex];
        const values = valueIndexes.map(vIndex => {
          const valueObj = spec.values[vIndex];
          return `${valueObj.value}${valueObj.price ? `(+¥${valueObj.price})` : ''}`;
        });
        
        if (values.length > 0) {
          selectedSpecsArray.push(`${spec.type}: ${values.join('/')}`);
        }
      });
      
      // 获取全局应用实例
      const app = getApp();
      
      // 确保购物车列表已初始化
      if (!app.globalData.cartList) {
        app.globalData.cartList = [];
      }

      // 构建购物车项
      const cartItem = {
        id: `${currentGoods._id}_${Date.now()}`,
        goodsId: currentGoods._id,
        name: currentGoods.name,
        image: currentGoods.cachedImage || currentGoods.image,
        selectedSpecs: selectedSpecsArray,
        quantity: 1,
        basePrice: currentGoods.price,
        specPrice: selectedPrice,
        price: selectedPrice,
        totalPrice: selectedPrice
      };
      
      // 更新全局购物车数据
      app.globalData.cartList.push(cartItem);
      app.globalData.cartTotalCount = app.globalData.cartList.length;
      app.globalData.cartTotalPrice = app.globalData.cartList.reduce((sum, item) => 
        sum + parseFloat(item.price), 0
      ).toFixed(2);
      
      // 更新页面数据
      this.setData({
        cartList: app.globalData.cartList,
        totalCount: app.globalData.cartTotalCount,
        totalPrice: app.globalData.cartTotalPrice
      });
      
      this.onCloseSkuPopup();
      
      wx.showToast({
        title: '已加入购物车',
        icon: 'success'
      });
    } catch (error) {
      console.error('加入购物车失败:', error);
      wx.showToast({
        title: '加入购物车失败',
        icon: 'none'
      });
    }
  },

  // 更新购物车
  updateCart(cartList) {
    try {
      const app = getApp();
      // 确保 cartList 是数组
      const newCartList = Array.isArray(cartList) ? cartList : [];
      
      // 计算总数和总价
      const totalCount = newCartList.length;
      const totalPrice = newCartList.reduce((sum, item) => {
        const itemPrice = parseFloat(item.totalPrice || item.price) || 0;
        const quantity = parseInt(item.quantity) || 1;
        return sum + (itemPrice * quantity);
      }, 0);

      // 更新全局数据
      app.globalData.cartList = newCartList;
      app.globalData.cartTotalCount = totalCount;
      app.globalData.cartTotalPrice = totalPrice.toFixed(2);
      
      // 更新页面数据
      this.setData({
        cartList: newCartList,
        totalCount: totalCount,
        totalPrice: totalPrice.toFixed(2)
      });
      
      console.log('购物车更新成功', {
        cartList: newCartList,
        totalCount,
        totalPrice: totalPrice.toFixed(2)
      });
    } catch (error) {
      console.error('更新购物车失败:', error);
      wx.showToast({
        title: '更新购物车失败',
        icon: 'none'
      });
    }
  },

  // 显示购物车
  showCart() {
    this.setData({
      showCart: true
    });
  },

  // 关闭购物车
  onCloseCart() {
    this.setData({
      showCart: false
    });
  },

  // 清空购物车
  clearCart() {
    console.log('清空购物车方法被调用');
    wx.showModal({
      title: '提示',
      content: '确定要清空购物车吗？',
      success: (res) => {
        if (res.confirm) {
          console.log('用户确认清空购物车');
          // 确保传入空数组而不是 undefined
          this.updateCart([]);
          this.onCloseCart();
        }
      }
    });
  },

  // 删除商品
  onDeleteCartItem(e) {
    const itemId = e.currentTarget.dataset.id;
    
    wx.showModal({
      title: '提示',
      content: '确定要删除这个商品吗？',
      success: (res) => {
        if (res.confirm) {
          // 确保购物车列表存在
          const cartList = this.data.cartList || [];
          const newCartList = cartList.filter(item => item.id !== itemId);
          
          // 更新购物车
          this.updateCart(newCartList);
          
          wx.showToast({
            title: '删除成功',
            icon: 'success'
          });
        }
      }
    });
  },
  // 去结算
  onCheckout() {
    const app = getApp();
    // 确保购物车数据存在且同步
    if (!app.globalData.cartList) {
      app.globalData.cartList = [];
    }
    
    // 检查购物车是否为空
    if (!this.data.cartList || this.data.cartList.length === 0) {
      wx.showToast({
        title: '购物车为空',
        icon: 'none'
      });
      return;
    }

    // 同步购物车数据到全局
    app.globalData.cartList = this.data.cartList;
    app.globalData.cartTotalPrice = this.data.totalPrice;
    app.globalData.cartTotalCount = this.data.totalCount;

    // 跳转到结算页面
    wx.navigateTo({
      url: '/pages/checkout/checkout'
    });
  },

  // 添加检查商品状态的方法
  async checkGoodsStatus(goodsList) {
    if (!goodsList || goodsList.length === 0) return goodsList;

    try {
      const db = wx.cloud.database();
      const _ = db.command;
      
      // 获取所有商品ID
      const goodsIds = goodsList.map(item => item._id);
      
      // 批量查询商品状态
      const statusRes = await db.collection('goods')
        .where({
          _id: _.in(goodsIds)
        })
        .field({
          _id: true,
          status: true
        })
        .get();

      // 创建状态映射
      const statusMap = {};
      statusRes.data.forEach(item => {
        statusMap[item._id] = item.status;
      });

      // 过滤掉已下架的商品
      return goodsList.filter(item => statusMap[item._id] === 1);
    } catch (error) {
      console.error('检查商品状态失败:', error);
      return goodsList;
    }
  },

  // 点击商品图片，跳转到商品详情
  onGoodsImageClick(e) {
    const index = e.currentTarget.dataset.index;
    const goods = this.data.goodsList[index];
    
    console.log('跳转到商品详情，商品ID:', goods._id);
    
    // 将商品完整信息存入临时缓存
    if (goods && goods.specs) {
      wx.setStorageSync(`temp_goods_${goods._id}`, {
        data: goods,
        timestamp: Date.now()
      });
    }
    
    // 跳转到商品详情页，并传递商品ID
    wx.navigateTo({
      url: `/pages/product-detail/product-detail?id=${goods._id}&hasCache=true`
    });
  }
})
