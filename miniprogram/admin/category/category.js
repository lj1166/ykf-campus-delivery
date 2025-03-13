const app = getApp()
const db = wx.cloud.database()

Page({
  data: {
    categoryList: [],
    showDialog: false,
    isEdit: false,
    editCategoryName: '',
    editDescription: '',
    currentId: ''
  },

  onLoad() {
    this.loadCategories()
  },

  onShow() {
    this.loadCategories()
  },

  // 加载分类列表
  async loadCategories() {
    try {
      const res = await db.collection('category').get()
      this.setData({
        categoryList: res.data
      })
    } catch (err) {
      wx.showToast({
        title: '加载失败',
        icon: 'none'
      })
    }
  },

  // 显示创建分类对话框
  showCreateDialog() {
    this.setData({
      showDialog: true,
      isEdit: false,
      editCategoryName: '',
      editDescription: ''
    })
  },

  // 显示编辑分类对话框
  bindEdit(e) {
    const { item } = e.currentTarget.dataset
    this.setData({
      showDialog: true,
      isEdit: true,
      editCategoryName: item.category_name,
      editDescription: item.description,
      currentId: item._id
    })
  },

  // 关闭对话框
  bindClose() {
    this.setData({
      showDialog: false
    })
  },

  // 确认创建或更新分类
  async bindConfirm() {
    const { isEdit, editCategoryName, editDescription, currentId } = this.data

    if (!editCategoryName) {
      wx.showToast({
        title: '请输入分类名称',
        icon: 'none'
      })
      return
    }

    try {
      if (isEdit) {
        // 更新分类
        await db.collection('category').doc(currentId).update({
          data: {
            category_name: editCategoryName,
            description: editDescription
          }
        })
      } else {
        // 创建分类
        await db.collection('category').add({
          data: {
            category_name: editCategoryName,
            description: editDescription
          }
        })
      }

      wx.showToast({
        title: isEdit ? '更新成功' : '创建成功'
      })

      this.setData({
        showDialog: false
      })
      this.loadCategories()
    } catch (err) {
      wx.showToast({
        title: isEdit ? '更新失败' : '创建失败',
        icon: 'none'
      })
    }
  },

  // 删除分类
  async bindDelete(e) {
    const id = e.currentTarget.dataset.id
    
    // 显示确认对话框
    wx.showModal({
      title: '确认删除',
      content: '删除分类将同时删除该分类下的所有商品，确定要删除吗？',
      success: async (res) => {
        if (res.confirm) {
          try {
            wx.showLoading({ title: '删除中...' })
            
            // 调用云函数删除分类及其商品
            const result = await wx.cloud.callFunction({
              name: 'deleteCategory',
              data: {
                categoryId: id
              }
            })

            wx.hideLoading()
            
            if (result.result.code === 200) {
              wx.showToast({ 
                title: `删除成功，共删除${result.result.data.deletedGoods}个商品`,
                icon: 'none',
                duration: 2000
              })
              // 重新加载分类列表
              this.loadCategories()
            } else {
              throw new Error(result.result.message)
            }
          } catch (err) {
            wx.hideLoading()
            wx.showToast({ 
              title: '删除失败：' + (err.message || '未知错误'), 
              icon: 'none',
              duration: 2000
            })
          }
        }
      }
    })
  }
})