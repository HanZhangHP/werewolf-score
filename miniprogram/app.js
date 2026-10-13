// 狼人杀积分小助手 v1
App({
  globalData: {
    openid: '',
    nickName: '',
    avatarUrl: '',
  },

  onLaunch() {
    wx.cloud.init({ env: 'cloud1-d3gt2r4m4e328a38e', traceUser: true });
    const openid = wx.getStorageSync('openid');
    if (openid) this.globalData.openid = openid;
    this.silentLogin();
  },

  // 静默登录：wx.login -> login 云函数 -> openid
  silentLogin(nickName, avatarUrl) {
    wx.login({
      success: () => {
        wx.cloud.callFunction({
          name: 'login',
          data: {
            nickName: nickName || this.globalData.nickName || '',
            avatarUrl: avatarUrl || this.globalData.avatarUrl || '',
          },
          success: res => {
            const r = res.result || {};
            if (r.code === 0 && r.data && r.data.openid) {
              this.globalData.openid = r.data.openid;
              wx.setStorageSync('openid', r.data.openid);
            } else {
              wx.showModal({ title: '登录失败', content: String(r.msg || '未知错误'), showCancel: false });
            }
          },
          fail: (e) => wx.showModal({ title: '登录失败', content: String((e && e.errMsg) || '请检查网络'), showCancel: false }),
        });
      },
      fail: () => wx.showToast({ title: '微信登录失败', icon: 'none' }),
    });
  },

  // 更新昵称头像后同步到后端
  updateProfile(nickName, avatarUrl) {
    this.globalData.nickName = nickName || this.globalData.nickName;
    this.globalData.avatarUrl = avatarUrl || this.globalData.avatarUrl;
    this.silentLogin(this.globalData.nickName, this.globalData.avatarUrl);
  },
});
