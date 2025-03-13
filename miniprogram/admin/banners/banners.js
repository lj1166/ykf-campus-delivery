Page({
  data: {
    banners: [],
    showModal: false,
    tempImageUrl: '',
    tempFilePath: '',
    formData: {
      title: '',
      linkUrl: '',
      order: 0
    },
    isEdit: false,
    currentId: '',
    // 裁剪相关
    showCropper: false,
    cropperSrc: '',
    canvasWidth: 300, // Canvas 宽度
    canvasHeight: 160, // Canvas 高度，按照16:9的比例
    imageInfo: null, // 存储图片信息
  },

  onLoad: function (options) {
    this.fetchBanners();
    // 获取设备信息以设置合适的Canvas大小
    const systemInfo = wx.getSystemInfoSync();
    const canvasWidth = systemInfo.windowWidth * 0.8;
    const canvasHeight = canvasWidth * 0.5333; // 保持16:9的比例
    this.setData({
      canvasWidth,
      canvasHeight
    });
  },

  onShow: function () {
    this.fetchBanners();
  },

  // 获取轮播图列表
  fetchBanners: function () {
    wx.showLoading({
      title: '加载中',
    });

    wx.cloud.callFunction({
      name: 'banner',
      data: {
        action: 'list'
      }
    }).then(res => {
      wx.hideLoading();
      // 对轮播图按顺序排序
      const banners = res.result.data.sort((a, b) => a.order - b.order);
      this.setData({
        banners: banners
      });
    }).catch(err => {
      wx.hideLoading();
      wx.showToast({
        title: '获取轮播图失败',
        icon: 'none'
      });
      console.error('获取轮播图失败', err);
    });
  },

  // 显示添加轮播图弹窗
  showAddModal: function () {
    this.setData({
      showModal: true,
      tempImageUrl: '',
      tempFilePath: '',
      formData: {
        title: '',
        linkUrl: '',
        order: this.data.banners.length + 1
      },
      isEdit: false,
      currentId: ''
    });
  },

  // 显示编辑轮播图弹窗
  handleEdit: function (e) {
    const index = e.currentTarget.dataset.index;
    const banner = this.data.banners[index];
    this.setData({
      showModal: true,
      tempImageUrl: banner.imageUrl,
      formData: {
        title: banner.title || '',
        linkUrl: banner.linkUrl || '',
        order: banner.order || 0
      },
      isEdit: true,
      currentId: banner._id
    });
  },

  // 处理删除轮播图
  handleDelete: function (e) {
    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '确认删除',
      content: '确定要删除这个轮播图吗？',
      success: (res) => {
        if (res.confirm) {
          this.deleteBanner(id);
        }
      }
    });
  },

  // 删除轮播图
  deleteBanner: function (id) {
    wx.showLoading({
      title: '删除中',
    });

    wx.cloud.callFunction({
      name: 'banner',
      data: {
        action: 'delete',
        id: id
      }
    }).then(res => {
      wx.hideLoading();
      if (res.result.success) {
        wx.showToast({
          title: '删除成功',
        });
        this.fetchBanners();
      } else {
        wx.showToast({
          title: '删除失败',
          icon: 'none'
        });
      }
    }).catch(err => {
      wx.hideLoading();
      wx.showToast({
        title: '删除失败',
        icon: 'none'
      });
      console.error('删除轮播图失败', err);
    });
  },

  // 隐藏弹窗
  hideModal: function () {
    this.setData({
      showModal: false
    });
  },

  // 选择图片
  chooseImage: function () {
    wx.chooseImage({
      count: 1,
      sizeType: ['original', 'compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const tempFilePath = res.tempFilePaths[0];
        
        // 使用微信内置的裁剪API
        wx.cropImage({
          src: tempFilePath, // 图片路径
          cropScale: '4:3', // 裁剪比例为4:3
          success: (result) => {
            // 裁剪成功后的图片路径
            const croppedImagePath = result.tempFilePath;
            this.setData({
              tempImageUrl: croppedImagePath,
              tempFilePath: croppedImagePath
            });
          },
          fail: (err) => {
            console.error('裁剪图片失败', err);
            // 如果用户取消裁剪，不做处理
            if (err.errMsg !== 'cropImage:fail cancel') {
              wx.showToast({
                title: '裁剪图片失败',
                icon: 'none'
              });
            }
          }
        });
      }
    });
  },

  // 在Canvas上绘制图片
  drawImageOnCanvas: function(imagePath, imageInfo) {
    const ctx = wx.createCanvasContext('cropperCanvas', this);
    const { canvasWidth, canvasHeight } = this.data;
    
    // 计算图片缩放比例，使其适应Canvas
    let drawWidth, drawHeight, offsetX = 0, offsetY = 0;
    const imageRatio = imageInfo.width / imageInfo.height;
    const canvasRatio = canvasWidth / canvasHeight;
    
    if (imageRatio > canvasRatio) {
      // 图片比Canvas更宽，以高度为基准缩放
      drawHeight = canvasHeight;
      drawWidth = drawHeight * imageRatio;
      offsetX = (canvasWidth - drawWidth) / 2;
    } else {
      // 图片比Canvas更高，以宽度为基准缩放
      drawWidth = canvasWidth;
      drawHeight = drawWidth / imageRatio;
      offsetY = (canvasHeight - drawHeight) / 2;
    }
    
    // 清空Canvas
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);
    
    // 绘制背景
    ctx.setFillStyle('#000000');
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    
    // 绘制图片
    ctx.drawImage(imagePath, offsetX, offsetY, drawWidth, drawHeight);
    
    // 绘制裁剪框
    ctx.setStrokeStyle('#ffffff');
    ctx.setLineWidth(2);
    ctx.strokeRect(10, 10, canvasWidth - 20, canvasHeight - 20);
    
    ctx.draw();
  },

  // 取消裁剪
  cancelCropper: function () {
    this.setData({
      showCropper: false,
      cropperSrc: ''
    });
  },

  // 确认裁剪
  confirmCropper: function () {
    const { canvasWidth, canvasHeight } = this.data;
    
    // 裁剪区域（简单起见，我们使用固定的裁剪区域）
    const cropArea = {
      x: 10,
      y: 10,
      width: canvasWidth - 20,
      height: canvasHeight - 20
    };
    
    wx.canvasToTempFilePath({
      x: cropArea.x,
      y: cropArea.y,
      width: cropArea.width,
      height: cropArea.height,
      destWidth: cropArea.width * 2, // 提高输出图片质量
      destHeight: cropArea.height * 2,
      canvasId: 'cropperCanvas',
      success: (res) => {
        this.setData({
          tempImageUrl: res.tempFilePath,
          tempFilePath: res.tempFilePath,
          showCropper: false
        });
      },
      fail: (err) => {
        console.error('裁剪图片失败', err);
        wx.showToast({
          title: '裁剪图片失败',
          icon: 'none'
        });
      }
    }, this);
  },

  // 表单输入处理
  onTitleInput: function (e) {
    this.setData({
      'formData.title': e.detail.value
    });
  },

  onLinkUrlInput: function (e) {
    this.setData({
      'formData.linkUrl': e.detail.value
    });
  },

  onOrderInput: function (e) {
    this.setData({
      'formData.order': parseInt(e.detail.value) || 0
    });
  },

  // 提交表单
  submitForm: function () {
    const { formData, tempFilePath, isEdit, currentId } = this.data;
    
    // 验证表单
    if (!formData.title.trim()) {
      return wx.showToast({
        title: '请输入轮播图标题',
        icon: 'none'
      });
    }
    
    if (!isEdit && !tempFilePath) {
      return wx.showToast({
        title: '请选择轮播图片',
        icon: 'none'
      });
    }
    
    wx.showLoading({
      title: isEdit ? '更新中' : '添加中',
    });
    
    // 如果是编辑且没有修改图片
    if (isEdit && !tempFilePath) {
      this.updateBannerData(currentId, formData, null);
      return;
    }
    
    // 如果需要上传新图片
    const cloudPath = `banners/${new Date().getTime()}_${Math.random().toString(36).substring(2)}.${tempFilePath.match(/\.(\w+)$/)[1]}`;
    
    wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: tempFilePath,
      success: res => {
        const imageUrl = res.fileID;
        if (isEdit) {
          this.updateBannerData(currentId, formData, imageUrl);
        } else {
          this.addBanner(formData, imageUrl);
        }
      },
      fail: err => {
        wx.hideLoading();
        wx.showToast({
          title: '图片上传失败',
          icon: 'none'
        });
        console.error('上传图片失败', err);
      }
    });
  },

  // 添加轮播图
  addBanner: function (formData, imageUrl) {
    wx.cloud.callFunction({
      name: 'banner',
      data: {
        action: 'add',
        banner: {
          title: formData.title,
          linkUrl: formData.linkUrl,
          order: formData.order,
          imageUrl: imageUrl,
          createTime: new Date()
        }
      }
    }).then(res => {
      wx.hideLoading();
      if (res.result.success) {
        wx.showToast({
          title: '添加成功',
        });
        this.hideModal();
        this.fetchBanners();
      } else {
        wx.showToast({
          title: '添加失败',
          icon: 'none'
        });
      }
    }).catch(err => {
      wx.hideLoading();
      wx.showToast({
        title: '添加失败',
        icon: 'none'
      });
      console.error('添加轮播图失败', err);
    });
  },

  // 更新轮播图数据
  updateBannerData: function (id, formData, imageUrl) {
    const updateData = {
      title: formData.title,
      linkUrl: formData.linkUrl,
      order: formData.order,
      updateTime: new Date()
    };
    
    if (imageUrl) {
      updateData.imageUrl = imageUrl;
    }
    
    wx.cloud.callFunction({
      name: 'banner',
      data: {
        action: 'update',
        id: id,
        banner: updateData
      }
    }).then(res => {
      wx.hideLoading();
      if (res.result.success) {
        wx.showToast({
          title: '更新成功',
        });
        this.hideModal();
        this.fetchBanners();
      } else {
        wx.showToast({
          title: '更新失败',
          icon: 'none'
        });
      }
    }).catch(err => {
      wx.hideLoading();
      wx.showToast({
        title: '更新失败',
        icon: 'none'
      });
      console.error('更新轮播图失败', err);
    });
  }
}); 