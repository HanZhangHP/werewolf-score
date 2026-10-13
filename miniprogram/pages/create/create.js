// 创建积分局：局名 + 我在局内的昵称（局内唯一、不可改）
const { call } = require('../../utils/api');

Page({
  data: { name: '', memberName: '', avatarUrl: '', submitting: false },

  onLoad() {
    const app = getApp();
    this.setData({ avatarUrl: app.globalData.avatarUrl || '' });
  },

  onChooseAvatar(e) {
    const { avatarUrl } = e.detail;
    this.setData({ avatarUrl });
    // 上传到云存储后再同步（MVP：直接用临时路径，提交时一并传后端）
  },

  onNameInput(e) { this.setData({ name: e.detail.value }); },
  onMemberNameInput(e) { this.setData({ memberName: e.detail.value }); },

  async submit() {
    const { name, memberName, avatarUrl } = this.data;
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
