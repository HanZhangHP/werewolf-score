// 首页：我的积分局列表
const { call } = require('../../utils/api');

// 仅本地隐藏名单（不改后端，别人不受影响）
const HIDE_KEY = 'hiddenGroups';

Page({
  data: { list: [], hiddenList: [], showHidden: false, loading: true, showPrivacy: false },

  onLoad() { this.checkPrivacy(); this.load(); },

  // 注意：onShow 不刷新数据。但 group 页会改掉导航栏标题，返回时要恢复。
  onShow() {
    wx.setNavigationBarTitle({ title: '我的积分局' });
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh());
  },

  // ---- 隐私授权弹窗（提审要求）：未同意前头像选择等接口不可用 ----
  checkPrivacy() {
    if (!wx.getPrivacySetting) return;
    wx.getPrivacySetting({
      success: res => {
        if (res.needAuthorization) this.setData({ showPrivacy: true });
      },
      fail: () => { /* 忽略 */ },
    });
  },
  onAgreePrivacy() {
    this.setData({ showPrivacy: false });
  },
  onDisagreePrivacy() {
    this.setData({ showPrivacy: false });
    wx.showModal({
      title: '提示',
      content: '需要同意《隐私保护指引》才能使用头像等功能，之后可在小程序右上角设置中重新授权。',
      showCancel: false,
    });
  },
  openPrivacyContract() {
    if (wx.openPrivacyContract) wx.openPrivacyContract();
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

  // 隐藏：只在自己手机上不显示（左滑后直接生效，底部可恢复）
  hideGroup(e) {
    const { id } = e.currentTarget.dataset;
    const hidden = this.getHidden();
    if (!hidden.includes(id)) hidden.push(id);
    this.setHidden(hidden);
    this.load();
  },
  unhideGroup(e) {
    const { id } = e.currentTarget.dataset;
    this.setHidden(this.getHidden().filter(x => x !== id));
    this.load();
  },
  toggleHidden() { this.setData({ showHidden: !this.data.showHidden }); },
});
