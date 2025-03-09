Page({
  /**
   * 页面的初始数据
   */
  data: {
    goods: null,
    loading: true,
    showSkuPopup: false,
    selectedSpecs: {},
    selectedPrice: '0.00',
    currentGoods: null,
    // 图片缓存相关
    imageCacheExpiration: 7 * 24 * 60 * 60 * 1000, // 图片缓存7天
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    if (options.id) {
      this.loadGoodsDetail(options.id);
    } else {
      wx.showToast({
        title: '商品信息不存在',
        icon: 'none',
        success: () => {
          setTimeout(() => {
            wx.navigateBack();
          }, 1500);
        }
      });
    }
  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow() {
    // 更新购物车显示
    const app = getApp();
    this.setData({
      cartList: app.globalData.cartList || [],
      totalCount: app.globalData.cartTotalCount || 0,
      totalPrice: app.globalData.cartTotalPrice || '0.00'
    });
  },

  /**
   * 加载商品详情
   */
  async loadGoodsDetail(goodsId) {
    wx.showLoading({
      title: '加载中...',
      mask: true
    });
    
    try {
      console.log('正在加载商品ID:', goodsId);
      
      // 先检查是否有临时缓存（来自搜索页面）
      const tempCacheKey = `temp_goods_${goodsId}`;
      const tempCache = wx.getStorageSync(tempCacheKey);
      
      if (tempCache && tempCache.data) {
        console.log('使用搜索页面传递的临时缓存数据:', tempCache.data);
        
        // 使用临时缓存数据
        const formattedGoods = {
          ...tempCache.data,
          price: parseFloat(tempCache.data.price).toFixed(2)
        };
        
        // 获取商品列表的图片缓存
        const imageCache = wx.getStorageSync('categoriesGoodsImageCache') || {};
        if (formattedGoods.image && imageCache[formattedGoods.image]) {
          formattedGoods.cachedImage = imageCache[formattedGoods.image];
        }
        
        this.setData({
          goods: formattedGoods,
          loading: false,
          currentGoods: formattedGoods
        });
        
        // 清除临时缓存
        wx.removeStorageSync(tempCacheKey);
        
        wx.hideLoading();
        return;
      }
      
      // 如果没有临时缓存，尝试从正常缓存加载
      const cacheKey = `goods_detail_${goodsId}`;
      const cachedData = wx.getStorageSync(cacheKey);
      const currentTime = new Date().getTime();
      
      // 获取商品列表的图片缓存
      const imageCache = wx.getStorageSync('categoriesGoodsImageCache') || {};
      
      if (cachedData) {
        try {
          const { data, timestamp } = JSON.parse(cachedData);
          // 如果缓存未过期，直接使用
          if (timestamp && (currentTime - timestamp < 24 * 60 * 60 * 1000)) {
            console.log('使用缓存数据:', data);
            
            // 使用商品列表的图片缓存
            if (data.image && imageCache[data.image]) {
              data.cachedImage = imageCache[data.image];
            }
            
            this.setData({
              goods: data,
              loading: false,
              currentGoods: data
            });
            
            wx.hideLoading();
            return;
          }
        } catch (e) {
          console.error('解析缓存数据失败:', e);
        }
      }
      
      // 从数据库加载
      const db = wx.cloud.database();
      console.log('从数据库加载商品:', goodsId);
      const result = await db.collection('goods')
        .doc(goodsId)
        .get();
        
      console.log('数据库返回结果:', result);
      if (result.data) {
        // 处理价格格式
        const formattedGoods = {
          ...result.data,
          price: parseFloat(result.data.price).toFixed(2)
        };
        
        // 使用商品列表的图片缓存
        if (formattedGoods.image && imageCache[formattedGoods.image]) {
          formattedGoods.cachedImage = imageCache[formattedGoods.image];
        }
        
        console.log('格式化后的商品数据:', formattedGoods);
        this.setData({
          goods: formattedGoods,
          loading: false,
          currentGoods: formattedGoods
        });
        
        // 缓存商品数据
        wx.setStorageSync(cacheKey, JSON.stringify({
          data: formattedGoods,
          timestamp: currentTime
        }));
      } else {
        console.error('商品数据为空');
        this.setData({
          loading: false
        });
        wx.showToast({
          title: '商品不存在',
          icon: 'none',
          duration: 2000
        });
        throw new Error('商品不存在');
      }
    } catch (error) {
      console.error('加载商品详情失败:', error);
      this.setData({
        loading: false
      });
      wx.showToast({
        title: '加载失败',
        icon: 'none'
      });
    } finally {
      wx.hideLoading();
    }
  },

  /**
   * 缓存图片
   */
  cacheImage(goods) {
    if (!goods || !goods.image) return;
    
    const fs = wx.getFileSystemManager();
    const USER_PATH = `${wx.env.USER_DATA_PATH}/imgcache`;
    
    // 确保缓存目录存在
    try {
      fs.accessSync(USER_PATH);
    } catch (e) {
      fs.mkdirSync(USER_PATH, true);
    }
    
    const cacheKey = `img_${goods._id}`;
    const cacheData = wx.getStorageSync(cacheKey);
    
    if (cacheData) {
      try {
        const { localPath, timestamp } = JSON.parse(cacheData);
        // 如果缓存未过期且文件存在，直接使用本地文件
        if (timestamp && (new Date().getTime() - timestamp < this.data.imageCacheExpiration)) {
          try {
            fs.accessSync(localPath);
            this.setData({
              'goods.cachedImage': localPath
            });
            return;
          } catch (e) {
            // 文件不存在，需要重新下载
            console.log('缓存文件不存在，重新下载:', goods._id);
          }
        }
      } catch (e) {
        console.error('解析缓存数据失败:', e);
      }
    }
    
    // 下载并缓存图片
    this.downloadAndCacheImage(goods, USER_PATH, fs);
  },

  /**
   * 下载并缓存图片
   */
  downloadAndCacheImage(goods, USER_PATH, fs) {
    const fileExt = goods.image.split('.').pop().split('?')[0] || 'jpg';
    const localPath = `${USER_PATH}/${goods._id}.${fileExt}`;
    
    wx.downloadFile({
      url: goods.image,
      success: (res) => {
        if (res.statusCode === 200) {
          try {
            // 将临时文件保存到本地
            fs.copyFileSync(res.tempFilePath, localPath);
            
            // 保存缓存信息
            const cacheData = JSON.stringify({
              localPath: localPath,
              timestamp: Date.now()
            });
            wx.setStorageSync(`img_${goods._id}`, cacheData);
            
            // 使用本地文件路径
            this.setData({
              'goods.cachedImage': localPath
            });
          } catch (e) {
            console.error('保存图片文件失败:', e);
          }
        }
      }
    });
  },

  /**
   * 图片加载错误处理
   */
  onImageError() {
    // 图片加载失败时使用原始URL
    this.setData({
      'goods.cachedImage': this.data.goods.image
    });
  },

  /**
   * 打开规格选择弹窗
   */
  onSelectGoods() {
    if (!this.data.goods) {
      wx.showToast({
        title: '商品信息不完整',
        icon: 'none'
      });
      return;
    }

    // 检查商品是否已经包含规格信息
    if (this.data.goods.specs) {
      this.setData({
        showSkuPopup: true,
        selectedSpecs: {},
        selectedPrice: '0.00'
      });
      return;
    }
    
    // 如果没有规格信息，从数据库获取
    const db = wx.cloud.database();
    db.collection('goods')
      .doc(this.data.goods._id)
      .field({
        specs: true
      })
      .get()
      .then(res => {
        if (res.data && res.data.specs) {
          // 更新商品规格信息
          this.setData({
            'goods.specs': res.data.specs,
            showSkuPopup: true,
            selectedSpecs: {},
            selectedPrice: '0.00'
          });
          
          // 更新缓存
          const cacheKey = `goods_detail_${this.data.goods._id}`;
          const cachedData = wx.getStorageSync(cacheKey);
          if (cachedData) {
            try {
              const parsedCache = JSON.parse(cachedData);
              parsedCache.data.specs = res.data.specs;
              wx.setStorageSync(cacheKey, JSON.stringify(parsedCache));
            } catch (e) {
              console.error('更新缓存失败:', e);
            }
          }
        } else {
          throw new Error('规格数据不完整');
        }
      })
      .catch(error => {
        console.error('获取商品规格失败:', error);
        wx.showToast({
          title: '获取规格信息失败',
          icon: 'none'
        });
      });
  },

  /**
   * 关闭规格选择弹窗
   */
  onCloseSkuPopup() {
    this.setData({
      showSkuPopup: false,
      selectedSpecs: {},
      selectedPrice: '0.00'
    });
  },

  /**
   * 选择规格
   */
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
      const spec = this.data.goods.specs[tIndex];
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

  /**
   * 添加到购物车
   */
  async onAddToCart() {
    const { goods, selectedSpecs, selectedPrice } = this.data;
    
    // 验证选择的规格价格是否大于0
    if (parseFloat(selectedPrice) <= 0) {
      wx.showToast({
        title: '请选择商品规格',
        icon: 'none'
      });
      return;
    }
    
    try {
      // 检查商品上架状态
      const db = wx.cloud.database();
      const goodsRes = await db.collection('goods')
        .doc(goods._id)
        .field({ status: true })
        .get();
        
      if (!goodsRes.data || goodsRes.data.status !== 1) {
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
        const spec = goods.specs[typeIndex];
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
        id: `${goods._id}_${Date.now()}`,
        goodsId: goods._id,
        name: goods.name,
        image: goods.cachedImage || goods.image,
        selectedSpecs: selectedSpecsArray,
        quantity: 1,
        basePrice: goods.price,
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

  /**
   * 预览图片
   */
  onPreviewImage() {
    if (!this.data.goods || !this.data.goods.image) return;
    
    wx.previewImage({
      current: this.data.goods.cachedImage || this.data.goods.image, // 当前显示图片的链接
      urls: [this.data.goods.cachedImage || this.data.goods.image], // 需要预览的图片链接列表
      showmenu: true, // 显示预览图片时的操作菜单
      success: (res) => {
        console.log('图片预览成功');
      },
      fail: (err) => {
        console.error('图片预览失败:', err);
        wx.showToast({
          title: '图片预览失败',
          icon: 'none'
        });
      }
    });
  },

  /**
   * 重试加载
   */
  onRetry() {
    const pages = getCurrentPages();
    const currentPage = pages[pages.length - 1];
    const options = currentPage.options;
    
    if (options.id) {
      this.setData({ loading: true });
      this.loadGoodsDetail(options.id);
    } else {
      wx.showToast({
        title: '商品ID不存在',
        icon: 'none'
      });
    }
  },
}) 