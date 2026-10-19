Component({
  properties: {
    title: { type: String, value: '' },
    showBack: { type: Boolean, value: true },
    backUrl: { type: String, value: '' },
    // customBack 为 true 时，点返回触发 bind:back 事件，由页面自己处理（不自动 navigateBack）
    customBack: { type: Boolean, value: false },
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
      if (this.data.customBack) {
        this.triggerEvent('back');
        return;
      }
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
