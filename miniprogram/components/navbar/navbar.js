Component({
  properties: {
    title: { type: String, value: '' },
    showBack: { type: Boolean, value: true },
  },
  data: { statusH: 0, navH: 44 },
  attached() {
    try {
      const sys = wx.getSystemInfoSync();
      const menu = wx.getMenuButtonBoundingClientRect();
      this.setData({
        statusH: sys.statusBarHeight || 0,
        navH: (menu.top - sys.statusBarHeight) * 2 + menu.height,
      });
    } catch (e) { /* 用默认值 */ }
  },
  methods: {
    goBack() {
      const pages = getCurrentPages();
      if (pages.length > 1) wx.navigateBack();
      else wx.reLaunch({ url: '/pages/index/index' });
    },
  },
});
