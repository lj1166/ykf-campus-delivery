const app = getApp()
const db = wx.cloud.database()
const _ = db.command

Page({
  data: {
    showCategoryPicker: false,
    categories: [],
    categoryData: [],
    formData: {
      name: '',
      price: '',
      description: '',
      image: '',
      specs: [],
      category_name: '',
      category_id: '',
      isEdit: false,
      goodsId: '',
      status: 1
    },
    isEdit: false,
    goodsId: '',
    openid: ''
  },

  showCategoryPicker() {
    this.loadCategories();
    this.setData({ showCategoryPicker: true });
  },

  onNameChange(e) {
    console.log('名称变更：', e.detail)
    this.setData({'formData.name': e.detail});
  },

  onPriceChange(e) {
    console.log('价格变更：', e.detail)
    this.setData({'formData.price': e.detail});
  },

  onDescriptionChange(e) {
    console.log('描述变更：', e.detail)
    this.setData({'formData.description': e.detail});
  },

  onCategoryPickerClose() {
    this.setData({ showCategoryPicker: false });
  },

  onCategoryConfirm(e) {
    const selectedIndex = e.detail.index;  // 获取选中项的索引
    const selectedCategory = this.data.categoryData[selectedIndex];  // 获取完整的分类数据
    
    console.log('选中的分类：', selectedCategory);
    
    this.setData({
      'formData.category_id': selectedCategory._id,  // 保存分类 ID
      'formData.category_name': selectedCategory.category_name,  // 使用 category_name 字段
      showCategoryPicker: false
    });
  },

  async loadCategories() {
    try {
      const db = wx.cloud.database();
      const res = await db.collection('category').get();
      
      console.log('获取到的分类列表：', res.data);
      
      // 将分类数据转换为选择器需要的格式
      const categories = res.data.map(item => item.category_name);  // 使用 category_name 字段
      const categoryData = res.data;  // 保存完整的分类数据
      
      this.setData({ 
        categories: categories,  // 选择器显示的选项
        categoryData: categoryData  // 用于获取选中分类的 ID
      });
    } catch (err) {
      console.error('加载分类失败：', err);
      wx.showToast({
        title: '加载分类失败',
        icon: 'error'
      });
    }
  },

  onLoad(options) {
    const that = this;
    
    // 通过云函数获取openid
    wx.cloud.callFunction({
      name: 'getOpenId'
    }).then(res => {
      const { openid } = res.result;
      console.log('通过云函数获取到openid:', openid);
      this.setData({
        openid: openid
      });
    }).catch(err => {
      console.error('获取openid失败:', err);
      wx.showToast({
        title: '获取用户信息失败',
        icon: 'none'
      });
    });

    this.loadCategories();
    
    const eventChannel = this.getOpenerEventChannel();
    eventChannel.on('editGoods', (goods) => {
      console.log('接收到的商品数据：', goods);
      if (!goods || !goods._id) {
        console.error('商品数据无效');
        wx.showToast({
          title: '商品数据无效',
          icon: 'none'
        });
        return;
      }

      this.setData({
        formData: {
          name: goods.name || '',
          price: String(goods.price || ''),
          price: String(goods.price) || '',
          description: goods.description || '',
          category_name: goods.category_name || '',
          category_id: goods.category_id || '',
          specs: goods.specs || [],
          image: goods.image || ''
        },
        isEdit: true,
        goodsId: goods._id
      });
      console.log('设置后的数据：', this.data);
    });
  },

  async uploadImages() {
    try {
      const res = await wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: ['album', 'camera']
      })

      wx.showLoading({
        title: '上传中...'
      })

      const file = res.tempFiles[0]
      const uploadResult = await wx.cloud.uploadFile({
        cloudPath: `goods/${Date.now()}-${Math.random().toString(36).slice(-6)}.${file.tempFilePath.split('.').pop()}`,
        filePath: file.tempFilePath
      })

      // 更新表单数据中的图片
      this.setData({
        'formData.image': uploadResult.fileID
      })

      wx.hideLoading()
      wx.showToast({
        title: '上传成功',
        icon: 'success'
      })
    } catch (err) {
      console.error('上传图片失败：', err)
      wx.hideLoading()
      if (err.errMsg !== 'chooseMedia:fail cancel') {
        wx.showToast({
          title: '上传失败',
          icon: 'error'
        })
      }
    }
  },

  removeImage() {
    const fileID = this.data.formData.image;
    if (fileID) {
      wx.showModal({
        title: '提示',
        content: '确定要删除该图片吗？',
        success: async (res) => {
          if (res.confirm) {
            try {
              wx.showLoading({ title: '删除中...' });
              // 删除云存储中的图片
              await wx.cloud.deleteFile({
                fileList: [fileID]
              });
              // 清空本地图片数据
              this.setData({
                'formData.image': ''
              });
              wx.hideLoading();
              wx.showToast({
                title: '删除成功',
                icon: 'success'
              });
            } catch (error) {
              console.error('删除图片失败：', error);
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
  },

  addSpec() {
    const specs = this.data.formData.specs || []
    specs.push({
      type: '',
      values: []
    })
    this.setData({
      'formData.specs': specs
    })
  },

  removeSpec(e) {
    const { specIndex } = e.currentTarget.dataset
    const specs = this.data.formData.specs
    specs.splice(specIndex, 1)
    this.setData({
      'formData.specs': specs
    })
  },

  addSpecValue(e) {
    const { specIndex } = e.currentTarget.dataset
    const specs = this.data.formData.specs
    specs[specIndex].values.push({
      value: '',
      price: 0
    })
    this.setData({
      'formData.specs': specs
    })
  },

  removeSpecValue(e) {
    const { specIndex, valIndex } = e.currentTarget.dataset
    const specs = this.data.formData.specs
    specs[specIndex].values.splice(valIndex, 1)
    this.setData({
      'formData.specs': specs
    })
  },

  onSpecTypeChange(e) {
    const { specIndex } = e.currentTarget.dataset
    const specs = this.data.formData.specs
    specs[specIndex].type = e.detail
    this.setData({
      'formData.specs': specs
    })
  },

  onSpecValueChange(e) {
    const { specIndex, valIndex } = e.currentTarget.dataset
    const specs = this.data.formData.specs
    specs[specIndex].values[valIndex].value = e.detail
    this.setData({
      'formData.specs': specs
    })
  },

  onSpecPriceChange(e) {
    const { specIndex, valIndex } = e.currentTarget.dataset;
    const specs = this.data.formData.specs;
    const value = e.detail.value;
    
    // 允许输入为空或者符合数字格式（整数或小数）
    if (value === '' || /^\d+\.?\d*$/.test(value)) {
      const price = value === '' ? '' : value;
      specs[specIndex].values[valIndex].price = price;
      this.setData({
        'formData.specs': specs
      });
    }
  },

  async onSubmit() {
    const { formData } = this.data
    
    if (!formData.name || !formData.price || !formData.description) {
      wx.showToast({
        title: '请填写完整信息',
        icon: 'none'
      })
      return
    }

    if (!formData.image) {
      wx.showToast({
        title: '请上传商品图片',
        icon: 'none'
      })
      return
    }

    if (!formData.category_id) {
      wx.showToast({
        title: '请选择商品分类',
        icon: 'none'
      })
      return
    }

    // 处理规格信息，转换价格为数值类型
    const processedSpecs = formData.specs.map(spec => ({
      ...spec,
      values: spec.values.map(val => ({
        ...val,
        price: val.price === '' ? 0 : parseFloat(val.price)
      }))
    }));

    if (processedSpecs.length > 0) {
      for (const spec of processedSpecs) {
        if (!spec.type || spec.values.length === 0) {
          wx.showToast({
            title: '请完善规格信息',
            icon: 'none'
          })
          return
        }
        for (const val of spec.values) {
          if (!val.value) {
            wx.showToast({
              title: '请完善规格值信息',
              icon: 'none'
            })
            return
          }
          // 验证价格是否为有效数字
          if (isNaN(val.price)) {
            wx.showToast({
              title: '请输入有效的价格',
              icon: 'none'
            })
            return
          }
        }
      }
    }

    try {
      wx.showLoading({
        title: '保存中...'
      })

      const result = await wx.cloud.callFunction({
        name: 'saveProduct',
        data: {
          name: formData.name,
          description: formData.description,
          price: parseFloat(formData.price),
          specs: processedSpecs,
          image: formData.image,
          category_id: formData.category_id
        }
      })

      if (result.result.code === 200) {
        wx.hideLoading()
        wx.showToast({
          title: '保存成功',
          icon: 'success'
        })

        // 清空表单
        this.setData({
          formData: {
            name: '',
            price: '',
            description: '',
            image: '',
            specs: [],
            category_name: '',
            category_id: ''
          }
        })

        // 刷新商品列表（如果上一页是商品列表页）
        const pages = getCurrentPages()
        const goodsPage = pages[pages.length - 2]
        if (goodsPage && goodsPage.route.includes('goods')) {
          goodsPage.fetchGoodsList()
        }
      } else {
        throw new Error(result.result.message)
      }
    } catch (err) {
      console.error('保存商品失败：', err)
      wx.hideLoading()
      wx.showToast({
        title: err.message || '保存失败',
        icon: 'error'
      })
    }
  },

  async onUpdate() {
    const { formData, goodsId } = this.data
    console.log('更新前的表单数据：', formData)
    console.log('商品ID：', goodsId)

    if (!goodsId) {
      wx.showToast({
        title: '商品ID不存在',
        icon: 'none'
      })
      return
    }

    if (!formData.name || !formData.price || !formData.description) {
      wx.showToast({
        title: '请填写完整信息',
        icon: 'none'
      })
      return
    }

    if (!formData.image) {
      wx.showToast({
        title: '请上传商品图片',
        icon: 'none'
      })
      return
    }

    if (!formData.category_id) {
      wx.showToast({
        title: '请选择商品分类',
        icon: 'none'
      })
      return
    }

    try {
      wx.showLoading({
        title: '更新中...'
      })

      const db = wx.cloud.database()

      const updateData = {
        name: formData.name.trim(),
        price: Number(formData.price),
        description: formData.description.trim(),
        category_id: formData.category_id,
        specs: formData.specs || [],
        image: formData.image,
        status: 1,
        updatedAt: db.serverDate()
      }

      console.log('准备更新的数据：', updateData)

      const res = await db.collection('goods').doc(goodsId).update({
        data: updateData
      })

      console.log('更新结果：', res)

      wx.hideLoading()
      wx.showToast({
        title: '更新成功',
        icon: 'success',
        duration: 2000,
        success: () => {
          setTimeout(() => {
            const pages = getCurrentPages()
            const goodsPage = pages[pages.length - 2]
            if (goodsPage && goodsPage.route.includes('goods')) {
              goodsPage.fetchGoodsList()
            }
            wx.navigateBack()
          }, 1000)
        }
      })

    } catch (error) {
      console.error('更新商品失败：', error)
      wx.hideLoading()
      wx.showToast({
        title: '更新失败',
        icon: 'none',
        duration: 2000
      })
    }
  },

  // 添加获取分类名称的方法
  getCategoryName(category_id) {
    const category = this.data.categories.find(item => item._id === category_id);
    return category ? category.name : '';
  }
})