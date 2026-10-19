Component({
  properties: {
    title: { type: String, value: '' },
    showBack: { type: Boolean, value: true },
    backUrl: { type: String, value: '' },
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
      const backUrl = this.data.backUrl || '';
      // back:xxx → navigateBack 无闪屏，并让目标页切到指定 tab
      if (backUrl.startsWith('back:')) {
        try { wx.setStorageSync('backTab', backUrl.slice(5)); } catch (e) {}
        wx.navigateBack();
        return;
      }
      if (backUrl) { wx.reLaunch({ url: backUrl }); return; }
      const pages = getCurrentPages();
      if (pages.length > 1) wx.navigateBack();
      else wx.reLaunch({ url: '/pages/index/index' });
    },
  },
});
