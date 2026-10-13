// 加入积分局：邀请码 + 我在局内的昵称（局内唯一、不可改）
// 支持分享链接带 code 参数自动填入
const { call } = require('../../utils/api');

Page({
  data: { code: '', memberName: '', avatarUrl: '', submitting: false },

  onLoad(options) {
    if (options.code) this.setData({ code: options.code });
    this.setData({ avatarUrl: getApp().globalData.avatarUrl || '' });
  },

  onChooseAvatar(e) { this.setData({ avatarUrl: e.detail.avatarUrl }); },
  onCodeInput(e) { this.setData({ code: e.detail.value }); },
  onMemberNameInput(e) { this.setData({ memberName: e.detail.value }); },

  async submit() {
    const { code, memberName, avatarUrl } = this.data;
    if (!code.trim()) return wx.showToast({ title: '请填写邀请码', icon: 'none' });
    if (!memberName.trim()) return wx.showToast({ title: '请填写你在局内的昵称', icon: 'none' });
    this.setData({ submitting: true });
    try {
      getApp().updateProfile('', avatarUrl);
      const { groupId } = await call('groupJoin', { inviteCode: code.trim(), memberName: memberName.trim(), avatarUrl });
      // 若该局曾被本地隐藏，重新加入时自动恢复显示
      try {
        const hidden = wx.getStorageSync('hiddenGroups') || [];
        wx.setStorageSync('hiddenGroups', hidden.filter(x => x !== groupId));
      } catch (e) { /* 忽略 */ }
      wx.redirectTo({ url: `/pages/group/group?groupId=${groupId}` });
    } catch (e) { /* 已 toast */ }
    this.setData({ submitting: false });
  },
});
