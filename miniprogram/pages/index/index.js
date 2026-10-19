// 首页：我的积分局列表
const { call } = require('../../utils/api');

// 本机删除名单：只影响自己手机上的列表，不改后端，别人不受影响
// storage key 沿用旧名 'hiddenGroups'，之前隐藏过的局继续保持不显示
const REMOVED_KEY = 'hiddenGroups';

Page({
  data: { list: [], loading: true, statusH: 0, navH: 44 },

  onLoad() {
    // 自定义导航栏高度：状态栏 + 胶囊对齐的标题栏
    try {
      const sys = wx.getSystemInfoSync();
      const menu = wx.getMenuButtonBoundingClientRect();
      this.setData({
        statusH: sys.statusBarHeight || 0,
        navH: (menu.top - sys.statusBarHeight) * 2 + menu.height,
      });
    } catch (e) { /* 用默认值 */ }
    this.load();
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh());
  },

  getRemoved() {
    try { return wx.getStorageSync(REMOVED_KEY) || []; } catch (e) { return []; }
  },
  setRemoved(arr) {
    try { wx.setStorageSync(REMOVED_KEY, arr); } catch (e) { /* 忽略 */ }
  },

  async load() {
    this.setData({ loading: true });
    try {
      const { list } = await call('groupList');
      const removed = this.getRemoved();
      const all = list || [];
      this.setData({
        list: all.filter(g => !removed.includes(g.groupId)),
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
  goRules() { wx.navigateTo({ url: '/pages/rules/rules' }); },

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

  // 删除：只从本机列表拿掉（局本身还在，别人不受影响；左滑点即删，不刷新）
  // 误删后点该局的旧分享链接/邀请码重新加入即可恢复显示
  deleteGroup(e) {
    const { id } = e.currentTarget.dataset;
    const removed = this.getRemoved();
    if (!removed.includes(id)) removed.push(id);
    this.setRemoved(removed);
    this.setData({ list: this.data.list.filter(g => g.groupId !== id) });
  },
});
