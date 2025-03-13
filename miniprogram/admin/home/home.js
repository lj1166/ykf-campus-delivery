Page({
  data: {
    menuList: [
      {
        title: '订单中心',
        icon: '../../images/admin_icons/IconParkSolidCommodity.png',
        url: '../orders/orders'
      },
      {
        title: '营业额与订单统计',
        icon: '../../images/admin_icons/MaterialSymbolsUserAttributes.png',
        url: '../statistics/statistics'
      },
      {
        title: '商品上传',
        icon: '../../images/admin_icons/MingcuteClassifyAdd2Fill.png',
        url: '../product/product'
      },
      {
        title: '商品分类中心',
        icon: '../../images/admin_icons/LetsIconsOrderFill.png',
        url: '/admin/category/category'
      },
      {
        title: '商品中心',
        url: '../goods/goods',
        icon: '../../images/admin_icons/LsiconGoodsSearchFilled.png'
      },
      {
        title: '轮播图中心',
        icon: '../../images/admin_icons/MaterialSymbolsSlideshow.png',
        url: '../banners/banners'
      },
      {
        title: '优惠券中心',
        icon: '../../images/admin_icons/RiCoupon4Fill.png',
        url: '../coupon/coupon'
      },
      {
        title: '积分商城中心',
        icon: '../../images/admin_icons/MaterialSymbolsSocialLeaderboardRounded.png',
        url: '../points/points'
      }
    ]
  },

  onLoad() {
    // 检查登录状态
    const adminAccount = wx.getStorageSync('adminAccount')
    if (!adminAccount) {
      wx.redirectTo({
        url: '../login/login'
      })
    }
  },

  // 跳转到对应的功能页面
  handleNavigation(e) {
    const url = e.currentTarget.dataset.url;
    wx.navigateTo({
      url: url
    });
  }
})