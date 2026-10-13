// 首页：我的积分局列表
const { call } = require('../../utils/api');

Page({
  data: { list: [], loading: true },

  onShow() { this.load(); },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh());
  },

  async load() {
    this.setData({ loading: true });
    try {
      const { list } = await call('groupList');
      this.setData({ list: list || [] });
    } catch (e) { /* toast 已在 api.js 处理 */ }
    this.setData({ loading: false });
  },

  goGroup(e) {
    wx.navigateTo({ url: `/pages/group/group?groupId=${e.currentTarget.dataset.id}` });
  },
  async togglePin(e) {
    const { id, pinned } = e.currentTarget.dataset;
    try {
      await call('groupPin', { groupId: id, pinned: !pinned });
      this.load();
    } catch (err) { /* toast 已在 api.js 处理 */ }
  },
  goCreate() { wx.navigateTo({ url: '/pages/create/create' }); },
  goJoin() { wx.navigateTo({ url: '/pages/join/join' }); },
});
