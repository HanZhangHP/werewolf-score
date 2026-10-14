// 创建积分局：局名 + 我在局内的昵称（局内唯一、不可改）
const { call, uploadAvatar } = require('../../utils/api');

Page({
  data: { name: '', memberName: '', avatarUrl: '', submitting: false },

  onLoad() {
    const pp = this.selectComponent('#privacyPopup');
    if (pp) pp.check();
    const app = getApp();
    const cached = app.globalData.avatarUrl || '';
    this.setData({ avatarUrl: cached.startsWith('cloud://') ? cached : '' });
  },

  async onChooseAvatar(e) {
    const temp = e.detail.avatarUrl;
    if (!temp) return;
    try { this.setData({ avatarUrl: await uploadAvatar(temp) }); } catch (err) { /* 已弹窗 */ }
  },

  onNameInput(e) { this._name = e.detail.value; },
  onMemberNameInput(e) { this._memberName = e.detail.value; },

  async submit() {
    const { avatarUrl } = this.data;
    const name = this._name !== undefined ? this._name : this.data.name;
    const memberName = this._memberName !== undefined ? this._memberName : this.data.memberName;
    if (!name.trim()) return wx.showToast({ title: '请填写积分局名称', icon: 'none' });
    if (!memberName.trim()) return wx.showToast({ title: '请填写你在局内的昵称', icon: 'none' });
    this.setData({ submitting: true });
    try {
      getApp().updateProfile('', avatarUrl);
      const { groupId } = await call('groupCreate', { name: name.trim(), memberName: memberName.trim(), avatarUrl });
      wx.redirectTo({ url: `/pages/group/group?groupId=${groupId}` });
    } catch (e) { /* 已 toast */ }
    this.setData({ submitting: false });
  },
});
