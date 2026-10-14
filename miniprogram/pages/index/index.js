// 首页：我的积分局列表
const { call } = require('../../utils/api');

// 仅本地隐藏名单（不改后端，别人不受影响）
const HIDE_KEY = 'hiddenGroups';

Page({
  data: { list: [], hiddenList: [], showHidden: false, loading: true },

  onLoad() {
    this.load();
  },

  // 注意：onShow 不刷新数据。但 group 页会改掉导航栏标题，返回时要恢复。
  onShow() {
    wx.setNavigationBarTitle({ title: '我的积分局' });
  },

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
    const id = e.currentTarget.dataset.id;
    // 已滑开时点一下先收起，不进局
    const item = (this.data.list || []).find(g => g.groupId === id);
    if (item && item._swipe) {
      this.setData({ list: this.data.list.map(g => ({ ...g, _swipe: false })) });
      return;
    }
    wx.navigateTo({ url: `/pages/group/group?groupId=${id}` });
  },
  async togglePin(e) {
    const { id, pinned } = e.currentTarget.dataset;
    try {
      await call('groupPin', { groupId: id, pinned: !pinned });
      // 只原地更新星标，不重排不刷新；下拉刷新时再按置顶排序
      this.setData({
        list: this.data.list.map(g => (g.groupId === id ? { ...g, pinned: !pinned } : g)),
      });
    } catch (err) { /* toast 已在 api.js 处理 */ }
  },
  goCreate() { wx.navigateTo({ url: '/pages/create/create' }); },
  goJoin() { wx.navigateTo({ url: '/pages/join/join' }); },

  // 左滑手势：滑开"隐藏"按钮
  onSwipeStart(e) {
    this._sx = e.touches[0].clientX;
    this._sy = e.touches[0].clientY;
  },
  onSwipeEnd(e) {
    if (this._sx == null) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - this._sx;
    const dy = t.clientY - this._sy;
    this._sx = null;
    // 横滑距离够大、且以横向为主，才算滑动（避免和上下滚动冲突）
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const id = e.currentTarget.dataset.id;
    this.setData({
      list: this.data.list.map(g => ({ ...g, _swipe: g.groupId === id ? dx < 0 : false })),
    });
  },

  // 隐藏：只在自己手机上不显示（本地直接挪列表，不重新拉取，底部可恢复）
  hideGroup(e) {
    const { id } = e.currentTarget.dataset;
    const hidden = this.getHidden();
    if (!hidden.includes(id)) hidden.push(id);
    this.setHidden(hidden);
    const item = this.data.list.find(g => g.groupId === id);
    this.setData({
      list: this.data.list.filter(g => g.groupId !== id),
      hiddenList: item ? [...this.data.hiddenList, item] : this.data.hiddenList,
    });
  },
  unhideGroup(e) {
    const { id } = e.currentTarget.dataset;
    this.setHidden(this.getHidden().filter(x => x !== id));
    const item = this.data.hiddenList.find(g => g.groupId === id);
    this.setData({
      hiddenList: this.data.hiddenList.filter(g => g.groupId !== id),
      // 恢复时保持置顶优先的排序（和后端一致）
      list: item
        ? [...this.data.list, item].sort((a, b) => (b.pinned - a.pinned))
        : this.data.list,
    });
  },
  // 删除：仅群主可见。二次确认后调后端级联删除，本地直接移除（不刷新）。
  deleteGroup(e) {
    const { id, name } = e.currentTarget.dataset;
    wx.showModal({
      title: '删除积分局',
      content: `确定删除「${name}」吗？该局的所有成员和对局记录都会被删除，且不可恢复。`,
      confirmText: '删除',
      confirmColor: '#c0392b',
      success: async res => {
        if (!res.confirm) return;
        try {
          await call('groupDelete', { groupId: id });
          wx.showToast({ title: '已删除', icon: 'none' });
          this.setHidden(this.getHidden().filter(x => x !== id));
          this.setData({
            list: this.data.list.filter(g => g.groupId !== id),
            hiddenList: this.data.hiddenList.filter(g => g.groupId !== id),
          });
        } catch (err) { /* 已 toast */ }
      },
    });
  },
  toggleHidden() { this.setData({ showHidden: !this.data.showHidden }); },
});
