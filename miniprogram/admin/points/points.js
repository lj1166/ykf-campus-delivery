Page({
  data: {
    productList: [],
    showForm: false,
    formData: {
      name: '',
      description: '',
      points: '',
      stock: '',
      image: '',
      status: 'active'
    },
    isEdit: false,
    currentId: ''
  },

  onLoad() {
    this.loadProductList()
  },

  onShow() {
    this.loadProductList()
  },

  // 加载商品列表
  async loadProductList() {
    try {
      wx.showLoading({
        title: '加载中',
      });

      const db = wx.cloud.database()
      const res = await db.collection('points')
        .orderBy('createTime', 'desc')
        .get()

      this.setData({
        productList: res.data
      });

      wx.hideLoading();
    } catch (error) {
      console.error('加载商品列表失败:', error);
      wx.hideLoading();
      wx.showToast({
        title: '加载失败',
        icon: 'error'
      });
    }
  },

  // 显示添加表单
  handleAddProduct() {
    this.setData({
      showForm: true,
      isEdit: false,
      currentId: '',
      formData: {
        name: '',
        description: '',
        points: '',
        stock: '',
        image: '',
        status: 'active'
      }
    });
  },

  // 显示编辑表单
  async handleEdit(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) {
      console.error('未找到商品ID');
      wx.showToast({
        title: '编辑失败',
        icon: 'error'
      });
      return;
    }

    try {
      wx.showLoading({
        title: '加载中',
      });

      const db = wx.cloud.database();
      const res = await db.collection('points').doc(id).get();
      
      if (!res.data) {
        throw new Error('未找到商品数据');
      }

      this.setData({
        showForm: true,
        isEdit: true,
        currentId: id,
        formData: {
          ...res.data,
          points: res.data.points.toString(),
          stock: res.data.stock.toString(),
          status: res.data.status || 'active'
        }
      });

      wx.hideLoading();
    } catch (error) {
      console.error('加载商品详情失败:', error);
      wx.hideLoading();
      wx.showToast({
        title: '加载失败',
        icon: 'error'
      });
    }
  },

  // 处理表单输入
  handleInput(e) {
    const { field } = e.currentTarget.dataset;
    let value = e.detail.value;

    // 对数字字段进行验证
    if (field === 'points' || field === 'stock') {
      value = value.replace(/[^\d]/g, ''); // 只允许数字
      if (value && parseInt(value) <= 0) return; // 不允许0或负数
    }

    this.setData({
      [`formData.${field}`]: value
    });
  },

  // 处理图片错误
  handleImageError(e) {
    const index = e.currentTarget.dataset.index;
    if (typeof index !== 'undefined') {
      // 列表中的图片加载失败
      const defaultImage = '../../images/default-product.png'; // 设置默认图片路径
      this.setData({
        [`productList[${index}].image`]: defaultImage
      });
    } else {
      // 表单预览图片加载失败
      this.setData({
        'formData.image': ''
      });
    }
  },

  // 选择图片
  async handleChooseImage() {
    try {
      const res = await wx.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        sourceType: ['album', 'camera']
      });

      wx.showLoading({
        title: '上传中...'
      });

      // 上传图片到云存储
      const cloudPath = `points/${Date.now()}-${Math.random().toString(36).substr(2)}.${res.tempFilePaths[0].match(/\.[^.]+?$/)[0]}`;
      const uploadRes = await wx.cloud.uploadFile({
        cloudPath,
        filePath: res.tempFilePaths[0]
      });

      // 如果是编辑模式，需要删除旧图片
      if (this.data.formData.image && this.data.formData.image.includes('cloud://')) {
        try {
          await wx.cloud.deleteFile({
            fileList: [this.data.formData.image]
          });
        } catch (error) {
          console.error('删除旧图片失败', error);
        }
      }

      this.setData({
        'formData.image': uploadRes.fileID
      });

      wx.hideLoading();
    } catch (error) {
      console.error('上传图片失败:', error);
      wx.hideLoading();
      wx.showToast({
        title: '上传失败',
        icon: 'error'
      });
    }
  },

  // 验证表单
  validateForm(formData) {
    if (!formData.name || formData.name.trim() === '') {
      wx.showToast({
        title: '请输入商品名称',
        icon: 'none'
      });
      return false;
    }

    if (!formData.description || formData.description.trim() === '') {
      wx.showToast({
        title: '请输入商品描述',
        icon: 'none'
      });
      return false;
    }

    if (!formData.points || isNaN(Number(formData.points)) || Number(formData.points) <= 0) {
      wx.showToast({
        title: '请输入有效的积分数值',
        icon: 'none'
      });
      return false;
    }

    if (!formData.stock || isNaN(Number(formData.stock)) || Number(formData.stock) < 0) {
      wx.showToast({
        title: '请输入有效的库存数量',
        icon: 'none'
      });
      return false;
    }

    if (!formData.image) {
      wx.showToast({
        title: '请上传商品图片',
        icon: 'none'
      });
      return false;
    }

    return true;
  },

  // 提交表单
  async handleSubmit() {
    const { formData, currentId, isEdit } = this.data;
    
    // 表单验证
    if (!this.validateForm(formData)) {
      return;
    }

    try {
      wx.showLoading({
        title: '保存中',
      });

      const db = wx.cloud.database();
      
      // 准备要保存的数据
      const saveData = {
        name: formData.name.trim(),
        description: formData.description.trim(),
        points: parseInt(formData.points),
        stock: parseInt(formData.stock),
        image: formData.image,
        status: formData.status || 'active',
        updateTime: db.serverDate()
      };

      console.log('准备保存的数据:', saveData);

      if (isEdit && currentId) {
        // 更新前检查文档是否存在
        try {
          const checkDoc = await db.collection('points').doc(currentId).get();
          if (!checkDoc.data) {
            throw new Error('商品不存在');
          }
        } catch (error) {
          console.error('检查商品存在失败:', error);
          throw new Error('商品不存在或已被删除');
        }

        // 更新
        const updateRes = await db.collection('points').doc(currentId).update({
          data: saveData
        });

        console.log('更新结果:', updateRes);

        if (!updateRes.stats || updateRes.stats.updated === 0) {
          throw new Error('更新失败，请重试');
        }
      } else {
        // 新增
        saveData.createTime = db.serverDate();
        const addRes = await db.collection('points').add({
          data: saveData
        });

        console.log('新增结果:', addRes);

        if (!addRes._id) {
          throw new Error('添加失败，请重试');
        }
      }

      wx.hideLoading();
      wx.showToast({
        title: '保存成功',
        icon: 'success',
        duration: 2000
      });

      // 延迟关闭表单，确保用户看到成功提示
      setTimeout(() => {
        this.setData({
          showForm: false,
          formData: {
            name: '',
            description: '',
            points: '',
            stock: '',
            image: '',
            status: 'active'
          }
        });
        this.loadProductList();
      }, 1500);

    } catch (error) {
      console.error('保存商品失败:', error);
      wx.hideLoading();
      wx.showToast({
        title: error.message || '保存失败',
        icon: 'error',
        duration: 2000
      });
    }
  },

  // 取消表单
  handleCancel() {
    this.setData({
      showForm: false
    });
  },

  // 删除商品
  async handleDelete(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) {
      console.error('未找到商品ID');
      wx.showToast({
        title: '删除失败',
        icon: 'error'
      });
      return;
    }

    wx.showModal({
      title: '确认删除',
      content: '确定要删除这个商品吗？删除后不可恢复。',
      success: async (res) => {
        if (res.confirm) {
          try {
            wx.showLoading({
              title: '删除中',
            });

            const db = wx.cloud.database();
            // 先获取商品信息以删除图片
            const product = await db.collection('points').doc(id).get();
            if (product.data.image && product.data.image.includes('cloud://')) {
              // 删除云存储中的图片
              await wx.cloud.deleteFile({
                fileList: [product.data.image]
              });
            }
            // 删除商品记录
            await db.collection('points').doc(id).remove();
            
            wx.hideLoading();
            wx.showToast({
              title: '删除成功',
              icon: 'success'
            });
            
            this.loadProductList();
          } catch (error) {
            console.error('删除商品失败:', error);
            wx.hideLoading();
            wx.showToast({
              title: '删除失败',
              icon: 'error'
            });
          }
        }
      }
    });
  }
}) 