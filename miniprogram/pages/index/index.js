// 首页：我的积分局列表
const { call } = require('../../utils/api');

// 仅本地隐藏名单（不改后端，别人不受影响）
const HIDE_KEY = 'hiddenGroups';

Page({
  data: { list: [], hiddenList: [], showHidden: false, loading: true },

  onShow() { this.load(); },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh());
  },

  getHidden() {
    try { return wx.getStorageSync(HIDE_KEY) || []; } catch (e) { return []; }
  },
  setHidden(arr) {
    try { wx.setStorageSync(HIDE_KEY, arr); } catch (e) { /* 忽略 */ }
  },

  async load() {
    this.setData({ loading: true });
    try {
      const { list } = await call('groupList');
      const hidden = this.getHidden();
      const all = list || [];
      this.setData({
        list: all.filter(g => !hidden.includes(g.groupId)),
        hiddenList: all.filter(g => hidden.includes(g.groupId)),
      });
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

  // 隐藏：只在自己手机上不显示
  hideGroup(e) {
    const { id, name } = e.currentTarget.dataset;
    wx.showModal({
      title: '隐藏积分局',
      content: `在你的列表中隐藏「${name}」？局数据不受影响，其他人照常可见。`,
      success: (res) => {
        if (!res.confirm) return;
        const hidden = this.getHidden();
        if (!hidden.includes(id)) hidden.push(id);
        this.setHidden(hidden);
        this.load();
      },
    });
  },
  unhideGroup(e) {
    const { id } = e.currentTarget.dataset;
    this.setHidden(this.getHidden().filter(x => x !== id));
    this.load();
  },
  toggleHidden() { this.setData({ showHidden: !this.data.showHidden }); },
});
