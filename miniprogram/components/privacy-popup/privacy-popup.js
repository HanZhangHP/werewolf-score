// 隐私授权弹窗组件：提审要求。未同意前头像选择等隐私接口会被系统静默拦截。
// 用法：页面 json 里注册，wxml 末尾放 <privacy-popup id="privacyPopup" />，onLoad 里调 this.selectComponent('#privacyPopup').check()
Component({
  data: { show: false },
  methods: {
    // 检查是否需要弹窗授权；已授权则什么都不做
    check() {
      if (!wx.getPrivacySetting) return;
      wx.getPrivacySetting({
        success: res => {
          if (res.needAuthorization) this.setData({ show: true });
        },
        fail: () => { /* 忽略 */ },
      });
    },
    onAgreePrivacy() {
      this.setData({ show: false });
    },
    onDisagreePrivacy() {
      this.setData({ show: false });
      wx.showModal({
        title: '提示',
        content: '需要同意《隐私保护指引》才能使用头像等功能，之后可在小程序右上角设置中重新授权。',
        showCancel: false,
      });
    },
    openPrivacyContract() {
      if (wx.openPrivacyContract) wx.openPrivacyContract();
    },
  },
});
