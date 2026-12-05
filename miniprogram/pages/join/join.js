// 加入积分局：分享链接直连（带 groupId）+ 我在局内的昵称（局内唯一，可在个人页改名）
// 老分享链接带 code 参数（邀请码）兼容保留
// 已加入过的人点分享：onLoad 先探查身份，直接进局，不用再填名字头像
const { call, uploadAvatar } = require('../../utils/api');

Page({
  data: { groupId: '', groupName: '', code: '', memberName: '', avatarUrl: '', submitting: false, gameId: '', checking: false },

  async onLoad(options) {
    if (options.groupId) this.setData({ groupId: options.groupId });
    if (options.name) this.setData({ groupName: decodeURIComponent(options.name) });
    if (options.code) this.setData({ code: options.code }); // 老链接兼容
    if (options.gameId) this.setData({ gameId: options.gameId });
    const cached = getApp().globalData.avatarUrl || '';
    this.setData({ avatarUrl: cached.startsWith('cloud://') ? cached : '' });
    // 已加入过：直接进局。静默探查（不用 call，避免失败时弹窗打扰新人填表）
    if (this.data.groupId || this.data.code) {
      this.setData({ checking: true });
      try {
        const res = await wx.cloud.callFunction({
          name: 'groupJoin',
          data: { groupId: this.data.groupId, inviteCode: this.data.code },
        });
        const r = (res.result || {});
        if (r.code === 0 && r.data && r.data.isMember) {
          const gid = r.data.groupId || this.data.groupId;
          if (this.data.gameId) {
            wx.redirectTo({ url: `/pages/game/game?gameId=${this.data.gameId}` });
          } else {
            wx.redirectTo({ url: `/pages/group/group?groupId=${gid}` });
          }
          return;
        }
      } catch (e) { /* 探查失败：当作未加入，留表单 */ }
      this.setData({ checking: false });
    }
  },

  async onChooseAvatar(e) {
    const temp = e.detail.avatarUrl;
    if (!temp) return;
    try { this.setData({ avatarUrl: await uploadAvatar(temp) }); } catch (err) { /* 已弹窗 */ }
  },
  onMemberNameInput(e) { this._memberName = e.detail.value; },

  async submit() {
    const { avatarUrl, groupId, code } = this.data;
    const memberName = this._memberName !== undefined ? this._memberName : this.data.memberName;
    if (!memberName.trim()) return wx.showToast({ title: '请填写你在局内的昵称', icon: 'none' });
    if (!groupId && !code) return wx.showToast({ title: '分享链接无效', icon: 'none' });
    this.setData({ submitting: true });
    try {
      getApp().updateProfile('', avatarUrl);
      const { groupId: gid } = await call('groupJoin', {
        groupId, inviteCode: code, // inviteCode 仅老链接兼容
        memberName: memberName.trim(), avatarUrl,
      });
      // 若该局曾被从本机列表删除，重新加入时自动恢复显示
      try {
        const hidden = wx.getStorageSync('hiddenGroups') || [];
        wx.setStorageSync('hiddenGroups', hidden.filter(x => x !== gid));
      } catch (e) { /* 忽略 */ }
      // 从 game 分享链接进来：加完局直接回本局；否则回积分局
      if (this.data.gameId) {
        wx.redirectTo({ url: `/pages/game/game?gameId=${this.data.gameId}` });
      } else {
        wx.redirectTo({ url: `/pages/group/group?groupId=${gid}` });
      }
    } catch (e) { /* 已 toast */ }
    this.setData({ submitting: false });
  },
});
