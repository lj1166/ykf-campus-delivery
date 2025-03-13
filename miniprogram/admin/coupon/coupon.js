Page({
  data: {
    couponList: [],
    showForm: false,
    formData: {
      name: '',
      value: '',
      minPurchase: '',
      validFrom: '',
      validTo: '',
      totalQuantity: '',
      remainingQuantity: '',
      description: '',
      status: 'active'
    },
    isEdit: false,
    currentId: ''
  },

  onLoad() {
    this.loadCouponList()
  },

  // 加载优惠券列表
  async loadCouponList() {
    try {
      wx.showLoading({
        title: '加载中',
      });
      
      const db = wx.cloud.database()
      const res = await db.collection('coupons')
        .orderBy('validTo', 'desc')
        .get()
      
      // 格式化日期和数值
      const formattedList = res.data.map(coupon => ({
        ...coupon,
        value: Number(coupon.value).toFixed(2),
        minPurchase: Number(coupon.minPurchase).toFixed(2),
        validFrom: coupon.validFrom.split('T')[0],
        validTo: coupon.validTo.split('T')[0]
      }));

      this.setData({
        couponList: formattedList
      });
      
      wx.hideLoading();
    } catch (error) {
      console.error('加载优惠券列表失败:', error);
      wx.hideLoading();
      wx.showToast({
        title: '加载失败',
        icon: 'error'
      });
    }
  },

  // 显示添加表单
  handleAddCoupon() {
    const now = new Date();
    const today = now.toISOString().split('T')[0];
    
    this.setData({
      showForm: true,
      isEdit: false,
      currentId: '',
      formData: {
        name: '',
        value: '',
        minPurchase: '',
        validFrom: today,
        validTo: today,
        totalQuantity: '',
        remainingQuantity: '',
        description: '',
        status: 'active'
      }
    });
  },

  // 显示编辑表单
  async handleEdit(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) {
      console.error('未找到优惠券ID');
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
      const res = await db.collection('coupons').doc(id).get();
      
      if (!res.data) {
        throw new Error('未找到优惠券数据');
      }

      // 格式化数据用于表单显示
      const formData = {
        ...res.data,
        value: Number(res.data.value).toFixed(2),
        minPurchase: Number(res.data.minPurchase).toFixed(2),
        validFrom: res.data.validFrom.split('T')[0],
        validTo: res.data.validTo.split('T')[0],
        status: res.data.status || 'active'
      };

      this.setData({
        showForm: true,
        isEdit: true,
        currentId: id,
        formData: formData
      });

      wx.hideLoading();
    } catch (error) {
      console.error('加载优惠券详情失败:', error);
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

    // 对金额字段进行格式化
    if (field === 'value' || field === 'minPurchase') {
      value = value.replace(/[^\d.]/g, ''); // 只允许数字和小数点
      if (value.split('.').length > 2) return; // 不允许多个小数点
      if (value.split('.')[1]?.length > 2) return; // 限制小数位数
    }

    this.setData({
      [`formData.${field}`]: value
    });
  },

  // 处理日期选择
  handleDateChange(e) {
    const { field } = e.currentTarget.dataset;
    const value = e.detail.value;

    // 验证日期
    if (field === 'validTo' && value < this.data.formData.validFrom) {
      wx.showToast({
        title: '结束日期不能早于开始日期',
        icon: 'none'
      });
      return;
    }

    this.setData({
      [`formData.${field}`]: value
    });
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
      
      // 准备要保存的数据，确保日期格式正确
      const saveData = {
        name: formData.name.trim(),
        description: formData.description.trim(),
        value: Number(formData.value),
        minPurchase: Number(formData.minPurchase),
        totalQuantity: Number(formData.totalQuantity),
        remainingQuantity: Number(formData.remainingQuantity),
        validFrom: formData.validFrom + 'T00:00:00.000Z',
        validTo: formData.validTo + 'T23:59:59.999Z',
        status: formData.status || 'active',
        updateTime: db.serverDate()
      };

      console.log('准备保存的数据:', saveData);

      if (isEdit && currentId) {
        // 更新前检查文档是否存在
        try {
          const checkDoc = await db.collection('coupons').doc(currentId).get();
          if (!checkDoc.data) {
            throw new Error('优惠券不存在');
          }
        } catch (error) {
          console.error('检查优惠券存在失败:', error);
          throw new Error('优惠券不存在或已被删除');
        }

        // 更新
        const updateRes = await db.collection('coupons').doc(currentId).update({
          data: saveData
        });

        console.log('更新结果:', updateRes);

        if (!updateRes.stats || updateRes.stats.updated === 0) {
          throw new Error('更新失败，请重试');
        }
      } else {
        // 新增
        saveData.createTime = db.serverDate();
        const addRes = await db.collection('coupons').add({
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
            value: '',
            minPurchase: '',
            totalQuantity: '',
            remainingQuantity: '',
            validFrom: '',
            validTo: '',
            status: 'active'
          }
        });
        this.loadCouponList();
      }, 1500);

    } catch (error) {
      console.error('保存优惠券失败:', error);
      wx.hideLoading();
      wx.showToast({
        title: error.message || '保存失败',
        icon: 'error',
        duration: 2000
      });
    }
  },

  // 表单验证
  validateForm(formData) {
    if (!formData.name || formData.name.trim() === '') {
      wx.showToast({
        title: '请输入优惠券名称',
        icon: 'none'
      });
      return false;
    }

    if (!formData.value || isNaN(Number(formData.value)) || Number(formData.value) <= 0) {
      wx.showToast({
        title: '请输入有效的优惠券面值',
        icon: 'none'
      });
      return false;
    }

    if (!formData.minPurchase || isNaN(Number(formData.minPurchase)) || Number(formData.minPurchase) < Number(formData.value)) {
      wx.showToast({
        title: '最低消费必须大于优惠券面值',
        icon: 'none'
      });
      return false;
    }

    if (!formData.validFrom || !formData.validTo) {
      wx.showToast({
        title: '请选择有效期',
        icon: 'none'
      });
      return false;
    }

    if (formData.validTo < formData.validFrom) {
      wx.showToast({
        title: '结束日期不能早于开始日期',
        icon: 'none'
      });
      return false;
    }

    if (!formData.totalQuantity || isNaN(Number(formData.totalQuantity)) || Number(formData.totalQuantity) <= 0) {
      wx.showToast({
        title: '请输入有效的发行数量',
        icon: 'none'
      });
      return false;
    }

    if (!formData.remainingQuantity || isNaN(Number(formData.remainingQuantity)) || 
        Number(formData.remainingQuantity) < 0 || 
        Number(formData.remainingQuantity) > Number(formData.totalQuantity)) {
      wx.showToast({
        title: '剩余数量必须小于等于发行数量',
        icon: 'none'
      });
      return false;
    }

    if (!formData.description || formData.description.trim() === '') {
      wx.showToast({
        title: '请输入优惠券描述',
        icon: 'none'
      });
      return false;
    }

    return true;
  },

  // 取消表单
  handleCancel() {
    this.setData({
      showForm: false
    });
  },

  // 删除优惠券
  async handleDelete(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) {
      console.error('未找到优惠券ID');
      wx.showToast({
        title: '删除失败',
        icon: 'error'
      });
      return;
    }

    wx.showModal({
      title: '确认删除',
      content: '确定要删除这个优惠券吗？删除后不可恢复。',
      success: async (res) => {
        if (res.confirm) {
          try {
            wx.showLoading({
              title: '删除中',
            });

            const db = wx.cloud.database();
            await db.collection('coupons').doc(id).remove();
            
            wx.hideLoading();
            wx.showToast({
              title: '删除成功',
              icon: 'success'
            });
            
            this.loadCouponList();
          } catch (error) {
            console.error('删除优惠券失败:', error);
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
});