// 加入积分局：邀请码 + 我在局内的昵称（局内唯一、不可改）
// 支持分享链接带 code 参数自动填入
const { call, uploadAvatar } = require('../../utils/api');

Page({
  data: { code: '', memberName: '', avatarUrl: '', submitting: false, gameId: '' },

  onLoad(options) {
    const pp = this.selectComponent('#privacyPopup');
    if (pp) pp.check();
    if (options.code) this.setData({ code: options.code });
    if (options.gameId) this.setData({ gameId: options.gameId });
    const cached = getApp().globalData.avatarUrl || '';
    this.setData({ avatarUrl: cached.startsWith('cloud://') ? cached : '' });
  },

  async onChooseAvatar(e) {
    const temp = e.detail.avatarUrl;
    if (!temp) return;
    try { this.setData({ avatarUrl: await uploadAvatar(temp) }); } catch (err) { /* 已弹窗 */ }
  },
  onCodeInput(e) { this._code = e.detail.value; },
  onMemberNameInput(e) { this._memberName = e.detail.value; },

  async submit() {
    const { avatarUrl } = this.data;
    const code = this._code !== undefined ? this._code : this.data.code;
    const memberName = this._memberName !== undefined ? this._memberName : this.data.memberName;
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
      // 从 game 分享链接进来：加完局直接回本局；否则回积分局
      if (this.data.gameId) {
        wx.redirectTo({ url: `/pages/game/game?gameId=${this.data.gameId}` });
      } else {
        wx.redirectTo({ url: `/pages/group/group?groupId=${groupId}` });
      }
    } catch (e) { /* 已 toast */ }
    this.setData({ submitting: false });
  },
});
