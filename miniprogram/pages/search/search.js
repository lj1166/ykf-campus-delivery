Page({
  data: {
    searchValue: '',
    keyword: '',
    historySearch: [],
    searchResults: [],
    showResults: false,
    loading: false,
    loadingMore: false,
    page: 1,
    pageSize: 10,
    hasMore: true,
    showEmpty: false,
    noResult: false,
    searchError: false,
    showSkuPopup: false,
    currentGoods: null,
    selectedSpecs: {},
    selectedPrice: 0
  },

  onLoad: function (options) {
    this.setData({
      historySearch: wx.getStorageSync('searchHistory') || []
    });
    
    // 如果有传入的关键词，直接搜索
    if (options.keyword) {
      this.setData({
        searchValue: options.keyword
      });
      this.handleSearch({
        detail: options.keyword
      });
    }
  },

  // 输入变化时触发
  handleSearchInput(e) {
    this.setData({
      searchValue: e.detail
    });
  },

  // 点击搜索按钮或回车时触发
  handleSearch(e) {
    const keyword = e.detail.trim();
    
    if (!keyword) {
      wx.showToast({
        title: '请输入搜索关键词',
        icon: 'none'
      });
      return;
    }
    
    // 保存到历史记录
    this.saveSearchHistory(keyword);
    
    // 执行搜索
    this.setData({
      keyword: keyword,
      page: 1,
      hasMore: true,
      searchResults: [],
      showEmpty: false,
      noResult: false,
      searchError: false,
      showResults: true,
      loading: true
    }, () => {
      this.searchProducts(keyword);
    });
  },

  // 搜索商品函数
  searchProducts: function(keyword, loadMore = false) {
    // 如果不是加载更多，显示加载中提示
    if (!loadMore) {
      wx.showLoading({
        title: '搜索中...',
      });
    }
    
    // 如果是加载更多，设置加载状态
    if (loadMore) {
      this.setData({ loadingMore: true });
    }
    
    const db = wx.cloud.database();
    const _ = db.command;
    
    // 使用正则表达式进行模糊搜索
    const regExp = db.RegExp({
      regexp: keyword,
      options: 'i', // 不区分大小写
    });
    
    // 构建查询条件，根据实际字段调整
    const query = {
      // 搜索商品名称或描述
      $or: [
        {
          name: regExp
        },
        {
          description: regExp
        }
      ]
    };

    // 获取商品列表的数据缓存
    const goodsCache = wx.getStorageSync('categoriesGoodsCache') || {};
    const imageCache = wx.getStorageSync('categoriesGoodsImageCache') || {};
    
    // 直接使用数据库API查询，支持分页
    db.collection('goods')
      .where(query)
      .skip((this.data.page - 1) * this.data.pageSize)
      .limit(this.data.pageSize)
      .field({
        _id: true,
        name: true,
        description: true,
        price: true,
        image: true
      })
      .get()
      .then(res => {
        console.log('搜索结果:', res.data);
        
        // 更新数据，如果是第一页则替换数据，否则追加数据
        const newResults = this.data.page === 1 ? res.data : [...this.data.searchResults, ...res.data];
        
        // 为每个商品添加缓存的数据
        newResults.forEach(item => {
          // 尝试从缓存获取完整的商品数据
          const cachedGoods = goodsCache[item._id];
          if (cachedGoods) {
            // 合并缓存的数据（保留搜索结果中的匹配字段，以防缓存数据过期）
            Object.assign(item, {
              ...cachedGoods,  // 包含了完整的商品数据（规格等）
              name: item.name,  // 保留搜索结果中的最新基本信息
              description: item.description,
              price: item.price,
              image: item.image,
              specs: cachedGoods.specs  // 确保规格信息被正确合并
            });
          }
          
          // 添加缓存的图片路径
          if (item.image) {
            item.cachedImage = imageCache[item.image] || item.image;
          }
        });
        
        this.setData({
          searchResults: newResults,
          loading: false,
          loadingMore: false,
          hasResult: newResults.length > 0,
          hasMore: res.data.length >= this.data.pageSize,
          showResults: true,
          showEmpty: this.data.page === 1 && res.data.length === 0,
          noResult: this.data.page === 1 && res.data.length === 0
        });
      })
      .catch(err => {
        console.error('搜索失败:', err);
        this.setData({
          loading: false,
          loadingMore: false,
          searchError: true
        });
        
        wx.showToast({
          title: '搜索失败',
          icon: 'error'
        });
      })
      .finally(() => {
        if (!loadMore) {
          wx.hideLoading();
        }
      });
  },

  // 页面卸载时清理过期缓存
  onUnload: function() {
    this.cleanExpiredCache();
  },
  
  // 清理过期缓存
  cleanExpiredCache: function() {
    const now = Date.now();
    const cacheTime = wx.getStorageSync('goodsImageCacheTime') || {};
    const imageCache = this.data.imageCache;
    let hasExpired = false;
    
    // 检查缓存时间，超过24小时的删除
    Object.keys(cacheTime).forEach(url => {
      if (now - cacheTime[url] > 24 * 60 * 60 * 1000) {
        delete imageCache[url];
        delete cacheTime[url];
        hasExpired = true;
      }
    });
    
    // 如果有过期缓存，更新存储
    if (hasExpired) {
      this.setData({ imageCache });
      wx.setStorage({
        key: 'goodsImageCache',
        data: imageCache
      });
      wx.setStorage({
        key: 'goodsImageCacheTime',
        data: cacheTime
      });
    }
  },

  // 加载更多
  onReachBottom() {
    if (!this.data.loading && !this.data.loadingMore && this.data.hasMore && this.data.showResults) {
      // 增加页码
      this.setData({
        page: this.data.page + 1
      }, () => {
        // 加载更多数据
        this.searchProducts(this.data.keyword || this.data.searchValue, true);
      });
    }
  },

  // 保存搜索历史
  saveSearchHistory(keyword) {
    let history = wx.getStorageSync('searchHistory') || [];
    
    // 如果已存在，则移除旧记录
    history = history.filter(item => item !== keyword);
    
    // 添加到开头
    history.unshift(keyword);
    
    // 只保留最近10条
    if (history.length > 10) {
      history = history.slice(0, 10);
    }
    
    // 保存到本地
    wx.setStorageSync('searchHistory', history);
    
    this.setData({
      historySearch: history
    });
  },

  // 清空历史记录
  clearHistory() {
    wx.showModal({
      title: '提示',
      content: '确定要清空搜索历史吗？',
      success: (res) => {
        if (res.confirm) {
          wx.removeStorageSync('searchHistory');
          this.setData({
            historySearch: []
          });
        }
      }
    });
  },

  // 点击历史记录项
  onHistoryItemClick(e) {
    const keyword = e.currentTarget.dataset.keyword;
    this.setData({
      searchValue: keyword,
      keyword: keyword,
      page: 1,
      hasMore: true,
      searchResults: [],
      showEmpty: false,
      noResult: false,
      searchError: false
    }, () => {
      this.searchProducts(keyword);
    });
  },
  
  // 点击商品项，跳转到商品详情
  onGoodsClick(e) {
    console.log('商品点击事件触发', e);
    const goodsId = e.currentTarget.dataset.id;
    console.log('商品ID:', goodsId);
    
    if (!goodsId) {
      console.error('未获取到商品ID');
      return;
    }
    
    // 从搜索结果中找到完整的商品信息
    const goods = this.data.searchResults.find(item => item._id === goodsId);
    
    if (goods && goods.specs) {
      // 将商品完整信息存入临时缓存
      wx.setStorageSync(`temp_goods_${goodsId}`, {
        data: goods,
        timestamp: Date.now()
      });
    }
    
    wx.navigateTo({
      url: `../product-detail/product-detail?id=${goodsId}&hasCache=true`,
      success: () => {
        console.log('跳转成功');
      },
      fail: (error) => {
        console.error('跳转失败:', error);
      }
    });
  },
  
  // 返回上一页
  goBack() {
    wx.navigateBack();
  },

  onSelectGoods(e) {
    const goods = e.currentTarget.dataset.goods;
    console.log('选择商品:', goods);
    
    // 检查商品数据中是否已经包含规格信息
    if (goods.specs) {
      // 直接使用已有的规格信息
      this.setData({
        currentGoods: goods,
        showSkuPopup: true,
        selectedSpecs: {},
        selectedPrice: parseFloat(goods.price).toFixed(2)
      });
    } else {
      // 如果没有规格信息，才从数据库获取
      const db = wx.cloud.database();
      db.collection('goods').doc(goods._id).field({
        specs: true,
        price: true
      }).get().then(res => {
        if (res.data && res.data.specs) {
          goods.specs = res.data.specs;
          
          this.setData({
            currentGoods: goods,
            showSkuPopup: true,
            selectedSpecs: {},
            selectedPrice: parseFloat(goods.price).toFixed(2)
          });
          
          // 更新缓存
          const goodsCache = wx.getStorageSync('categoriesGoodsCache') || {};
          if (goodsCache[goods._id]) {
            goodsCache[goods._id].specs = res.data.specs;
            wx.setStorageSync('categoriesGoodsCache', goodsCache);
          }
        } else {
          throw new Error('规格数据不完整');
        }
      }).catch(error => {
        console.error('获取商品规格失败:', error);
        wx.showToast({
          title: '获取规格信息失败',
          icon: 'none'
        });
      });
    }
  },

  onCloseSkuPopup() {
    this.setData({
      showSkuPopup: false,
      currentGoods: null,
      selectedSpecs: {},
      selectedPrice: 0
    });
  },

  onSelectSpec(e) {
    const { typeIndex, valueIndex } = e.currentTarget.dataset;
    console.log('选择规格:', typeIndex, valueIndex);
    
    const selectedSpecs = { ...this.data.selectedSpecs };
    const key = `${typeIndex}-${valueIndex}`;
    
    // 切换选中状态
    if (selectedSpecs[key]) {
      delete selectedSpecs[key];
    } else {
      selectedSpecs[key] = true;
    }
    
    // 计算所有选中规格的附加价格总和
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

  onAddToCart() {
    const { currentGoods, selectedSpecs, selectedPrice } = this.data;
    
    try {
      // 检查商品上架状态
      const db = wx.cloud.database();
      db.collection('goods')
        .doc(currentGoods._id)
        .field({ status: true })
        .get()
        .then(res => {
          if (!res.data || res.data.status !== 1) {
            wx.showToast({
              title: '该商品已下架',
              icon: 'none',
              duration: 2000
            });
            this.onCloseSkuPopup();
            return;
          }
          
          // 构建规格数组
          const selectedSpecsArray = [];
          const specsByType = {};
          
          Object.keys(selectedSpecs).forEach(key => {
            const [typeIndex, valueIndex] = key.split('-').map(Number);
            const spec = currentGoods.specs[typeIndex];
            const valueObj = spec.values[valueIndex];
            
            if (!specsByType[spec.type]) {
              specsByType[spec.type] = [];
            }
            
            specsByType[spec.type].push(
              `${valueObj.value}${valueObj.price ? `(+¥${valueObj.price})` : ''}`
            );
          });
          
          Object.keys(specsByType).forEach(type => {
            selectedSpecsArray.push(`${type}: ${specsByType[type].join('/')}`);
          });
          
          // 构建购物车项
          const cartItem = {
            id: `${currentGoods._id}_${Date.now()}`,
            goodsId: currentGoods._id,
            name: currentGoods.name,
            image: currentGoods.image,
            selectedSpecs: selectedSpecsArray,
            quantity: 1,
            basePrice: currentGoods.price,
            specPrice: selectedPrice,
            price: selectedPrice,
            totalPrice: selectedPrice
          };
          
          // 更新全局购物车数据
          const app = getApp();
          // 确保 cartList 已初始化
          if (!app.globalData.cartList) {
            app.globalData.cartList = [];
          }
          
          app.globalData.cartList.push(cartItem);
          app.globalData.cartTotalCount = app.globalData.cartList.length;
          app.globalData.cartTotalPrice = app.globalData.cartList.reduce((sum, item) => 
            sum + parseFloat(item.price), 0
          ).toFixed(2);
          
          this.onCloseSkuPopup();
          
          wx.showToast({
            title: '已加入购物车',
            icon: 'success'
          });
        })
        .catch(error => {
          console.error('检查商品状态失败:', error);
          wx.showToast({
            title: '加入购物车失败',
            icon: 'none'
          });
        });
    } catch (error) {
      console.error('加入购物车失败:', error);
      wx.showToast({
        title: '加入购物车失败',
        icon: 'none'
      });
    }
  }
})